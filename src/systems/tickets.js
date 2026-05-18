const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
  StringSelectMenuBuilder
} = require("discord.js");
const { getGuildConfig, saveGuildConfig } = require("../database/guildStore");
const { normalizeColor, safeChannel } = require("../utils/discord");
const { isTicketStaff } = require("../utils/permissions");
const { logEmbed, sendLog, userLogEmbed } = require("../utils/logs");

const TICKET_CHANNEL_PERMISSIONS = [
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.ReadMessageHistory
];
const EMBED_SEPARATOR_LINE = "\u2500".repeat(42);

async function sendTicketPanel(interaction, config) {
  const panel = getTicketPanel(config, config.ticket.selectedPanelId);
  const channel = safeChannel(interaction.guild, panel.panelChannelId) || interaction.channel;
  const validation = validateTicketPanel(interaction.guild, panel, channel);
  if (validation.length) {
    return interaction.reply({
      content: `Antes de enviar o painel, corrija:\n${validation.map(item => `- ${item}`).join("\n")}`,
      flags: MessageFlags.Ephemeral
    });
  }

  const embed = buildTicketEmbed(panel, "panel", config);

  const components = [];
  if (panel.useSelectMenu && panel.selectOptions?.length) {
    components.push(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`ticket:open:${panel.id}`)
        .setPlaceholder("Selecione uma opcao...")
        .addOptions(panel.selectOptions.slice(0, 25).map(option => ({
          label: option.title.slice(0, 100),
          value: option.id,
          description: (option.description || "Abrir ticket").slice(0, 100),
          emoji: cleanEmoji(option.emoji)
        })))
    ));
  }

  if (panel.useButton !== false) {
    const button = panel.button || {};
    const builder = new ButtonBuilder()
      .setCustomId(`ticket:openButton:${panel.id}`)
      .setLabel(button.label || "Abrir Ticket")
      .setStyle(buttonStyle(button.color));
    const emoji = cleanEmoji(button.emoji);
    if (emoji) builder.setEmoji(emoji);
    components.push(new ActionRowBuilder().addComponents(builder));
  }

  const sent = await channel.send({ embeds: [embed], components }).catch(error => ({ error }));
  if (sent?.error) {
    return interaction.reply({ content: `Nao consegui enviar o painel: ${sent.error.message}`, flags: MessageFlags.Ephemeral });
  }
  return interaction.reply({ content: `Painel enviado em ${channel}.`, flags: MessageFlags.Ephemeral });
}

async function openTicket(interaction) {
  const config = getGuildConfig(interaction.guild.id);
  const panelId = interaction.customId.split(":")[2] || config.ticket.selectedPanelId;
  const basePanel = getTicketPanel(config, panelId);
  const optionId = interaction.isStringSelectMenu?.() ? interaction.values?.[0] : null;
  const option = optionId ? (basePanel.selectOptions || []).find(item => item.id === optionId) : null;
  const panel = applyTicketOption(basePanel, option);
  const existing = findExistingTicket(config, interaction.user.id, panel);
  if (existing) return interaction.reply({ content: `Voce ja tem um ticket aberto: <#${existing[0]}>`, flags: MessageFlags.Ephemeral });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const updated = saveGuildConfig(interaction.guild.id, cfg => { cfg.ticket.counter += 1; });
  const number = String(updated.ticket.counter).padStart(4, "0");
  const overwrites = [
    { id: interaction.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: interaction.user.id, allow: TICKET_CHANNEL_PERMISSIONS },
    { id: interaction.client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ReadMessageHistory] }
  ];
  const staffRoles = panel.staffRoleIds?.length ? panel.staffRoleIds : (panel.staffRoleId ? [panel.staffRoleId] : []);
  for (const roleId of staffRoles) {
    overwrites.push({ id: roleId, allow: TICKET_CHANNEL_PERMISSIONS });
  }

  const panelChannel = safeChannel(interaction.guild, panel.panelChannelId) || interaction.channel;
  const ticketChannelName = buildPrettyTicketChannelName(panel, interaction.user, number, option);
  let channel;

  if (panel.useTopic && panelChannel?.threads) {
    channel = await panelChannel.threads.create({
      name: ticketChannelName,
      type: ChannelType.PrivateThread,
      autoArchiveDuration: 1440,
      invitable: false,
      reason: `Ticket de ${interaction.user.tag} (${interaction.user.id})`
    }).catch(() => null);
    if (channel?.members?.add) await channel.members.add(interaction.user.id).catch(() => null);
  }

  if (!channel) {
    channel = await interaction.guild.channels.create({
      name: ticketChannelName,
      type: ChannelType.GuildText,
      parent: panel.categoryId || interaction.channel?.parentId || undefined,
      permissionOverwrites: overwrites,
      topic: `Ticket de ${interaction.user.tag} (${interaction.user.id})`
    }).catch(() => interaction.guild.channels.create({
      name: buildSafeTicketChannelName(panel, interaction.user, number, option),
      type: ChannelType.GuildText,
      parent: panel.categoryId || interaction.channel?.parentId || undefined,
      permissionOverwrites: overwrites,
      topic: `Ticket de ${interaction.user.tag} (${interaction.user.id})`
    }).catch(error => ({ error })));
  }

  if (channel?.error) {
    return interaction.editReply({ content: `Nao consegui abrir o ticket: ${channel.error.message}` });
  }

  const ticketData = { ownerId: interaction.user.id, panelId: panel.id, optionId: option?.id || null, open: true, claimedBy: null, createdAt: Date.now() };
  saveGuildConfig(interaction.guild.id, cfg => {
    cfg.tickets[channel.id] = ticketData;
  });

  const embed = buildInternalTicketEmbed(panel, config, {
    ticket: ticketData,
    owner: interaction.member || interaction.user,
    option
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:claim").setLabel("Assumir").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:addMember").setLabel("Adicionar Membro").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:transfer").setLabel("Repassar Ticket").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:close").setLabel("Fechar").setStyle(ButtonStyle.Danger)
  );
  const staffMentions = staffRoles.map(roleId => `<@&${roleId}>`).join(" ");
  const controlMessage = await channel.send({ content: `${interaction.user}${staffMentions ? ` ${staffMentions}` : ""}`, embeds: [embed], components: [row] }).catch(() => null);
  if (controlMessage?.id) {
    saveGuildConfig(interaction.guild.id, cfg => {
      if (cfg.tickets[channel.id]) cfg.tickets[channel.id].controlMessageId = controlMessage.id;
    });
  }
  const automaticEmbed = buildTicketAutomaticMessageEmbed(panel, config);
  if (automaticEmbed) await channel.send({ embeds: [automaticEmbed] }).catch(() => null);
  await interaction.editReply(ticketOpenedReply(interaction, channel, config));
  return sendLog(interaction.guild, "ticket", userLogEmbed("Ticket aberto", interaction.member || interaction.user, [
    `Ticket: ${channel}`,
    `Painel: **${basePanel.name || basePanel.title || "Ticket"}**`,
    option ? `Opcao: **${option.title}**` : null,
    `Horario: <t:${Math.floor(Date.now() / 1000)}:T>`
  ], config.menuColor));
}

function getTicketPanel(config, panelId) {
  const panels = config.ticketPanels || {};
  if (panelId && panels[panelId]) return { id: panelId, ...panels[panelId] };
  if (config.ticket.selectedPanelId && panels[config.ticket.selectedPanelId]) {
    return { id: config.ticket.selectedPanelId, ...panels[config.ticket.selectedPanelId] };
  }

  return {
    id: "default",
    name: "Ticket padrao",
    categoryId: config.ticket.categoryId,
    panelChannelId: config.ticket.panelChannelId,
    staffRoleId: config.ticket.staffRoleId,
    staffRoleIds: config.ticket.staffRoleId ? [config.ticket.staffRoleId] : [],
    logChannelId: config.ticket.logChannelId,
    title: config.ticket.title,
    description: config.ticket.description,
    color: config.ticket.color,
    image: config.ticket.image,
    bannerImage: config.ticket.bannerImage || config.ticket.image,
    thumbnailImage: config.ticket.thumbnailImage || null,
    openMessage: config.ticket.openMessage,
    automaticMessage: config.ticket.automaticMessage || defaultTicketAutomaticMessage(),
    ticketLimit: config.ticket.ticketLimit || "global"
  };
}

function buildTicketEmbed(panel, kind, config) {
  const data = kind === "internal" ? panel.internalEmbed : panel.panelEmbed;
  const items = data?.items || [];
  const firstText = items.find(item => item.type === "text");
  const gallery = items.find(item => item.type === "gallery");
  const embed = new EmbedBuilder()
    .setDescription(renderItems(items, kind === "internal" ? panel.openMessage : panel.description))
    .setColor(normalizeColor(data?.color || panel.color || config.menuColor));
  const banner = panel.bannerImage || panel.image || null;
  const thumbnail = panel.thumbnailImage || null;
  if (firstText?.thumbnail) embed.setThumbnail(firstText.thumbnail);
  else if (thumbnail) embed.setThumbnail(thumbnail);
  if (banner && kind === "panel") embed.setImage(banner);
  if (gallery?.images?.[0]) embed.setImage(gallery.images[0]);
  return embed;
}

function buildInternalTicketEmbed(panel, config, meta = {}) {
  const ticket = meta.ticket || {};
  const owner = meta.owner || null;
  const claimedBy = meta.claimedBy || null;
  const option = meta.option || null;
  const ownerName = owner?.displayName || owner?.globalName || owner?.username || "usuario";
  const ownerIcon = owner?.displayAvatarURL?.({ size: 128 }) || null;
  const claimedIcon = claimedBy?.displayAvatarURL?.({ size: 128 }) || ownerIcon;
  const data = panel.internalEmbed || {};
  const message = panel.openMessage || renderItems(data.items || [], "Descreva seu problema e aguarde a equipe.");
  const lines = [
    `**Assumido por:** ${ticket.claimedBy ? `<@${ticket.claimedBy}>` : "`Ninguem`"}`,
    `**Pedido por:** ${ticket.ownerId ? `<@${ticket.ownerId}>` : "`N/A`"}`,
    option ? `**Opcao selecionada:** \`${option.title || "Opcao"}\`` : null,
    "",
    EMBED_SEPARATOR_LINE,
    "",
    message
  ];

  const embed = new EmbedBuilder()
    .setTitle(`Ticket - ${ownerName}`)
    .setDescription(lines.filter(line => line !== null).join("\n"))
    .setColor(normalizeColor(data.color || panel.color || config.menuColor));

  if (ownerIcon) embed.setAuthor({ name: `Aberto por ${ownerName}`, iconURL: ownerIcon });
  if (claimedIcon) embed.setThumbnail(claimedIcon);
  return embed;
}

function buildTicketAutomaticMessageEmbed(panel, config) {
  const automaticMessage = panel.automaticMessage || defaultTicketAutomaticMessage();
  if (automaticMessage.enabled === false) return null;
  const description = String(automaticMessage.description || "").trim();
  if (!description) return null;
  return new EmbedBuilder()
    .setTitle(String(automaticMessage.title || "Assistente Virtual da Nox").slice(0, 256))
    .setDescription(description.slice(0, 4096))
    .setColor(normalizeColor(automaticMessage.color || panel.color || config.menuColor));
}

function defaultTicketAutomaticMessage() {
  return {
    enabled: true,
    title: "Assistente Virtual da Nox",
    description: "Ola, sou o Assistente Virtual da Nox.\n\nTenho algumas perguntas para te fazer. Elas precisam ser respondidas para agilizar seu atendimento.",
    color: "#2B6CFF"
  };
}

function renderItems(items, fallback) {
  if (!items.length) return fallback || "Configure esta embed.";
  return items.map(item => {
    if (item.type === "separator") return renderSeparator(item);
    if (item.type === "gallery") return "";
    return renderTextItem(item);
  }).filter(Boolean).join("\n") || fallback || "Configure esta embed.";
}

function renderTextItem(item) {
  return [
    item.title ? renderHeading(item.title) : null,
    item.description || null
  ].filter(Boolean).join("\n");
}

function renderHeading(value) {
  const text = String(value || "").trim();
  return text.startsWith("#") ? text : `# ${text}`;
}

function renderSeparator(item) {
  const spacing = item.size === "grande" ? "\n\n" : "\n";
  return item.line ? `${EMBED_SEPARATOR_LINE}${spacing}` : spacing;
}

function buttonStyle(style) {
  const styles = {
    Primary: ButtonStyle.Primary,
    Secondary: ButtonStyle.Secondary,
    Success: ButtonStyle.Success,
    Danger: ButtonStyle.Danger
  };
  return styles[style] || ButtonStyle.Success;
}

function cleanEmoji(value) {
  const emoji = String(value || "").trim();
  if (!emoji) return undefined;
  if (/^<a?:\w{2,32}:\d{17,20}>$/.test(emoji)) return emoji;
  if (/^\d{17,20}$/.test(emoji)) return emoji;
  if (!/[a-zA-Z0-9_]/.test(emoji) && emoji.length <= 8) return emoji;
  return undefined;
}

async function claimTicket(interaction) {
  const config = getGuildConfig(interaction.guild.id);
  const ticket = config.tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal nao e um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (!isTicketStaff(interaction.member, config, ticket.panelId)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode assumir.", flags: MessageFlags.Ephemeral });
  const updated = saveGuildConfig(interaction.guild.id, cfg => { cfg.tickets[interaction.channel.id].claimedBy = interaction.user.id; });
  await updateTicketControlMessage(interaction, updated, updated.tickets[interaction.channel.id], interaction.message);
  await interaction.reply(`${interaction.user} assumiu este ticket.`);
  return sendLog(interaction.guild, "ticket", userLogEmbed("Ticket assumido", interaction.member || interaction.user, [
    `Ticket: ${interaction.channel}`,
    `Assumido em: <t:${Math.floor(Date.now() / 1000)}:T>`
  ], config.menuColor));
}

async function closeTicket(interaction, reason = "Sem motivo informado.", reportFields = {}) {
  const config = getGuildConfig(interaction.guild.id);
  const ticket = config.tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal nao e um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (interaction.user.id !== ticket.ownerId && !isTicketStaff(interaction.member, config, ticket.panelId)) {
    return interaction.reply({ content: "Voce nao pode fechar este ticket.", flags: MessageFlags.Ephemeral });
  }
  await interaction.deferReply();

  const messages = await interaction.channel.messages.fetch({ limit: 100 }).catch(() => null);
  const transcript = messages
    ? buildTranscript(messages.reverse(), {
      channel: interaction.channel,
      closedBy: interaction.user,
      reason,
      ticket
    })
    : "Nao foi possivel gerar transcript.";

  saveGuildConfig(interaction.guild.id, cfg => {
    cfg.tickets[interaction.channel.id].open = false;
    cfg.tickets[interaction.channel.id].closedAt = Date.now();
    cfg.tickets[interaction.channel.id].closedBy = interaction.user.id;
    cfg.tickets[interaction.channel.id].closeReason = reason;
  });

  const panel = getTicketPanel(config, ticket.panelId);
  const feedbackInTicket = await requestTicketFeedback(interaction, config, ticket);
  await sendTicketReport(interaction, config, ticket, transcript, messages, reason, reportFields);

  if (interaction.channel.permissionOverwrites?.edit) {
    await interaction.channel.permissionOverwrites.edit(ticket.ownerId, {
      SendMessages: false,
      ViewChannel: feedbackInTicket ? true : false
    }).catch(() => null);
  }

  const deleteDelay = feedbackInTicket ? 120_000 : 10_000;
  await interaction.editReply(`Ticket fechado. Motivo: **${reason.slice(0, 120)}**\nEste canal sera apagado em ${feedbackInTicket ? "2 minutos" : "10 segundos"}.`);

  const logChannel = safeChannel(interaction.guild, panel.logChannelId || config.logs.ticket || config.logs.basic);
  if (logChannel?.isTextBased()) {
    await logChannel.send({
      embeds: [userLogEmbed("Ticket fechado", interaction.member || interaction.user, [
        `Ticket: ${interaction.channel}`,
        `Dono: <@${ticket.ownerId}>`,
        `Motivo: **${reason}**`,
        `Fechado em: <t:${Math.floor(Date.now() / 1000)}:T>`
      ], config.menuColor)],
      files: [{ attachment: Buffer.from(transcript, "utf8"), name: `${interaction.channel.name}-transcript.txt` }]
    }).catch(() => null);
  }

  setTimeout(() => interaction.channel.delete("Ticket fechado").catch(() => null), deleteDelay);
}

async function addTicketMember(interaction, targetId) {
  const config = getGuildConfig(interaction.guild.id);
  const ticket = config.tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal nao e um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (!isTicketStaff(interaction.member, config, ticket.panelId)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode adicionar membros.", flags: MessageFlags.Ephemeral });

  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!member) return interaction.reply({ content: "Membro nao encontrado neste servidor.", flags: MessageFlags.Ephemeral });

  await grantTicketAccess(interaction.channel, member.id);

  const response = `${member} foi adicionado ao ticket por ${interaction.user}.`;
  if (interaction.isAnySelectMenu?.()) return interaction.update({ content: response, components: [] });
  return interaction.reply({ content: response, flags: MessageFlags.Ephemeral });
}

async function transferTicket(interaction, targetId) {
  const config = getGuildConfig(interaction.guild.id);
  const ticket = config.tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal nao e um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (!isTicketStaff(interaction.member, config, ticket.panelId)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode repassar.", flags: MessageFlags.Ephemeral });

  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!member) return interaction.reply({ content: "Administrador nao encontrado neste servidor.", flags: MessageFlags.Ephemeral });
  if (!isTicketStaff(member, config, ticket.panelId)) return interaction.reply({ content: "Esse membro nao possui um cargo autorizado neste ticket.", flags: MessageFlags.Ephemeral });

  const updated = saveGuildConfig(interaction.guild.id, cfg => {
    cfg.tickets[interaction.channel.id].claimedBy = member.id;
  });

  await grantTicketAccess(interaction.channel, member.id);

  if (interaction.isAnySelectMenu?.()) await interaction.update({ content: `${interaction.user} repassou este ticket para ${member}.`, components: [] });
  else await interaction.reply(`${interaction.user} repassou este ticket para ${member}.`);
  await updateTicketControlMessage(interaction, updated, updated.tickets[interaction.channel.id]);
  return sendLog(interaction.guild, "ticket", userLogEmbed("Ticket repassado", interaction.member || interaction.user, [
    `Ticket: ${interaction.channel}`,
    `Novo responsavel: ${member}`,
    `Horario: <t:${Math.floor(Date.now() / 1000)}:T>`
  ], config.menuColor));
}

async function grantTicketAccess(channel, memberId) {
  if (channel.members?.add) {
    await channel.members.add(memberId).catch(() => null);
    return;
  }

  if (channel.permissionOverwrites?.edit) {
    await channel.permissionOverwrites.edit(memberId, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true
    }).catch(() => null);
  }
}

async function updateTicketControlMessage(interaction, config, ticket, sourceMessage = null) {
  if (!ticket) return;
  const basePanel = getTicketPanel(config, ticket.panelId);
  const option = ticket.optionId ? (basePanel.selectOptions || []).find(item => item.id === ticket.optionId) : null;
  const panel = applyTicketOption(basePanel, option);
  const owner = await interaction.guild.members.fetch(ticket.ownerId).catch(() => null)
    || await interaction.client.users.fetch(ticket.ownerId).catch(() => null);
  const claimedBy = ticket.claimedBy
    ? await interaction.guild.members.fetch(ticket.claimedBy).catch(() => null)
      || await interaction.client.users.fetch(ticket.claimedBy).catch(() => null)
    : null;
  const embed = buildInternalTicketEmbed(panel, config, { ticket, owner, claimedBy, option });
  const message = sourceMessage?.edit
    ? sourceMessage
    : ticket.controlMessageId
      ? await interaction.channel.messages.fetch(ticket.controlMessageId).catch(() => null)
      : null;
  if (message?.edit) await message.edit({ embeds: [embed] }).catch(() => null);
}

async function requestTicketFeedback(interaction, config, ticket) {
  if (config.feedback?.enabled === false) return false;
  const owner = await interaction.client.users.fetch(ticket.ownerId).catch(() => null);
  if (!owner) return false;

  const row = feedbackRatingRow(interaction.guild.id, interaction.channel.id);
  const embed = new EmbedBuilder()
    .setTitle("Feedback do Atendimento")
    .setColor(normalizeColor(config.menuColor))
    .setDescription(config.feedback?.message || "Opa, sou Nox Assistente.\n\nGostaria de fazer um feedback do atendimento?")
    .setFooter({ text: "Clique em uma estrela para avaliar." })
    .setTimestamp();

  const dm = await owner.send({ embeds: [embed], components: [row] }).catch(() => null);
  if (dm) return false;

  const fallback = new EmbedBuilder()
    .setTitle("Feedback do Atendimento")
    .setColor(normalizeColor(config.menuColor))
    .setDescription(config.feedback?.fallbackMessage || "Opa, sou Nox Assistente.\n\nVi que sua DM esta fechada. Gostaria de fazer um feedback do atendimento por aqui?")
    .setFooter({ text: "Clique em uma estrela para avaliar antes do canal ser apagado." })
    .setTimestamp();
  await interaction.channel.send({ content: `<@${ticket.ownerId}>`, embeds: [fallback], components: [row] }).catch(() => null);
  return true;
}

function feedbackRatingRow(guildId, channelId) {
  return new ActionRowBuilder().addComponents(
    [1, 2, 3, 4, 5].map(rating => new ButtonBuilder()
      .setCustomId(`feedback:rate:${guildId}:${channelId}:${rating}`)
      .setLabel(String(rating))
      .setEmoji("\u2b50")
      .setStyle(ButtonStyle.Secondary))
  );
}

async function sendTicketReport(interaction, config, ticket, transcript, messages, reason, reportFields = {}) {
  if (config.reports?.enabled === false || !config.reports?.channelId) return;
  const channel = safeChannel(interaction.guild, config.reports.channelId);
  if (!channel?.isTextBased?.()) return;

  const report = buildTicketReport(interaction, config, ticket, messages, reason, reportFields);
  const embed = new EmbedBuilder()
    .setTitle("Relatorio de Ticket")
    .setColor(normalizeColor(config.menuColor))
    .setDescription(report.summary)
    .setTimestamp();

  await channel.send({
    embeds: [embed],
    files: [
      { attachment: Buffer.from(report.text, "utf8"), name: `${interaction.channel.name}-relatorio.txt` },
      { attachment: Buffer.from(transcript, "utf8"), name: `${interaction.channel.name}-transcript.txt` }
    ]
  }).catch(() => null);
}

function buildTicketReport(interaction, config, ticket, messages, reason, reportFields = {}) {
  const list = messages ? [...messages.values()] : [];
  const userMessages = list.filter(msg => !msg.author.bot);
  const botMessages = list.filter(msg => msg.author.bot);
  const first = list[0];
  const last = list[list.length - 1];
  const claimed = ticket.claimedBy ? `<@${ticket.claimedBy}>` : "Nao assumido";
  const createdAt = ticket.createdAt ? `<t:${Math.floor(ticket.createdAt / 1000)}:F>` : "N/A";
  const closedAt = `<t:${Math.floor(Date.now() / 1000)}:F>`;
  const panel = getTicketPanel(config, ticket.panelId);
  const option = ticket.optionId ? (panel.selectOptions || []).find(item => item.id === ticket.optionId) : null;
  const ownerMention = `<@${ticket.ownerId}>`;
  const ownerTag = list.find(msg => msg.author.id === ticket.ownerId)?.author?.tag || ticket.ownerId;
  const technician = ticket.claimedBy ? `<@${ticket.claimedBy}> (${ticket.claimedBy})` : `${interaction.user.tag} (${interaction.user.id})`;
  const textMessages = userMessages
    .filter(msg => msg.author.id === ticket.ownerId)
    .map(msg => msg.cleanContent || msg.content || "")
    .filter(Boolean);
  const customerReport = textMessages.slice(0, 6).map(text => `- ${text.slice(0, 260)}`).join("\n") || "Nao informado.";
  const evidence = detectTicketEvidence(list);
  const diagnosis = reportFields.diagnosis || "Nao informado";
  const solution = reportFields.solution || "Nao informado";
  const result = reportFields.result || "Nao informado";
  const notes = reportFields.notes || "Nao informado";
  const relevant = userMessages
    .map(msg => msg.cleanContent || msg.content || "")
    .filter(Boolean)
    .slice(-8);
  const summaryText = relevant.length
    ? relevant.map((text, index) => `${index + 1}. ${text.slice(0, 220)}`).join("\n")
    : "Nao houve mensagens de texto suficientes para resumir.";

  const summary = [
    `Ticket: ${interaction.channel}`,
    `Dono: <@${ticket.ownerId}>`,
    `Assumido por: ${claimed}`,
    `Fechado por: ${interaction.user}`,
    `Criado em: ${createdAt}`,
    `Fechado em: ${closedAt}`,
    `Motivo: **${reason}**`,
    `Mensagens: **${list.length}** (${userMessages.length} usuarios / ${botMessages.length} bot)`,
    option ? `Categoria/Opcao: **${option.title}**` : null,
    "",
    "**Resumo automatico**",
    summaryText.slice(0, 1700)
  ].filter(line => line !== null).join("\n");

  const text = [
    "NOX TWEAKS",
    "RELATORIO DE ATENDIMENTO",
    "",
    `Numero do Chamado: ${interaction.channel.name} (${interaction.channel.id})`,
    `Data: ${formatReportDate(ticket.createdAt || Date.now())}`,
    `Tecnico Responsavel: ${technician}`,
    "",
    "1. IDENTIFICACAO DO ATENDIMENTO",
    `Data do atendimento: ${formatReportDate(ticket.createdAt || Date.now())}`,
    `Hora de encerramento: ${formatReportTime(Date.now())}`,
    "Canal de atendimento: [x] Discord  [ ] WhatsApp  [ ] E-mail  [ ] Outro",
    "Tipo de atendimento: [x] Suporte tecnico  [ ] Venda  [ ] Pos-venda  [ ] Reclamacao",
    "",
    "2. DADOS DO CLIENTE",
    `Nome / Nick: ${ownerTag}`,
    `Discord / Contato: ${ownerMention} (${ticket.ownerId})`,
    "E-mail: Nao informado",
    "Perfil do cliente: [ ] Novo  [ ] Recorrente  [ ] VIP",
    `Produto / Plano adquirido: ${option?.title || "Nao informado"}`,
    "Sistema Operacional: Nao informado",
    "Processador (CPU): Nao informado",
    "Placa de video (GPU): Nao informado",
    "Memoria RAM: Nao informado",
    "",
    "3. DESCRICAO DO PROBLEMA / SOLICITACAO",
    `Categoria: ${option?.title || "Outro"}`,
    "Jogo / Software afetado: Nao informado",
    "Frequencia: [ ] Sempre  [ ] As vezes  [ ] Raramente",
    "Gravidade: [ ] Critica  [ ] Alta  [ ] Media  [ ] Baixa",
    "Relato do cliente:",
    customerReport,
    "",
    `Evidencias apresentadas: ${evidence.checks}`,
    `Detalhes das evidencias: ${evidence.details}`,
    "",
    "4. DIAGNOSTICO TECNICO",
    `Causa identificada: ${diagnosis}`,
    `Configuracoes verificadas: ${diagnosis}`,
    "Tweaks aplicados anteriormente: Nao informado",
    "Conflitos / incompatibilidades: Nao informado",
    "Ferramentas usadas: Nao informado",
    "",
    "5. SOLUCAO APLICADA",
    `Tweaks / otimizacoes realizadas: ${solution}`,
    `Configuracoes alteradas (reg, BIOS, driver): ${solution}`,
    "Scripts / ferramentas utilizadas: Nao informado",
    `Orientacoes passadas ao cliente: ${solution}`,
    `Tempo de execucao: ${formatTicketDuration(ticket.createdAt, Date.now())}`,
    "",
    "6. RESULTADO E VALIDACAO",
    "Problema resolvido? [ ] Sim  [ ] Parcialmente  [ ] Nao",
    `Melhoria de performance observada: ${result}`,
    "Feedback do cliente: Nao informado",
    `Pontos pendentes / acompanhamento: ${result}`,
    "Status final do chamado: [x] Encerrado  [ ] Em acompanhamento  [ ] Escalonado",
    "",
    "7. AVALIACAO DE SATISFACAO E OBSERVACOES",
    "Nota do cliente (NPS): [ ] 1  [ ] 2  [ ] 3  [ ] 4  [ ] 5",
    "Notas internas do tecnico:",
    `Motivo do fechamento: ${reason}`,
    notes,
    "",
    "Reincidencia do problema? [ ] Sim  [ ] Nao  [ ] Primeira vez",
    "Sugestoes de melhoria: Nao informado",
    "Encaminhamento: [x] Nenhum  [ ] Outro tecnico  [ ] Financeiro  [ ] Suporte avancado",
    "",
    "Assinatura do Tecnico: _______________________",
    "Confirmacao do Cliente: _______________________",
    "",
    "RESUMO AUTOMATICO DO CHAT",
    "=========================",
    summaryText,
    "",
    "METADADOS DO TICKET",
    "===================",
    `Criado em: ${ticket.createdAt ? new Date(ticket.createdAt).toISOString() : "N/A"}`,
    `Fechado em: ${new Date().toISOString()}`,
    `Primeira mensagem: ${first?.createdAt?.toISOString?.() || "N/A"}`,
    `Ultima mensagem: ${last?.createdAt?.toISOString?.() || "N/A"}`,
    `Total mensagens: ${list.length}`,
    `Mensagens usuarios: ${userMessages.length}`,
    `Mensagens bot: ${botMessages.length}`
  ].join("\n");

  return { summary, text };
}

function detectTicketEvidence(messages) {
  const list = messages || [];
  const attachments = list.flatMap(msg => [...(msg.attachments?.values?.() || [])]);
  const content = list.map(msg => msg.cleanContent || msg.content || "").join(" ").toLowerCase();
  const hasImage = attachments.some(file => /\.(png|jpe?g|gif|webp)$/i.test(file.name || file.url || ""));
  const hasVideo = attachments.some(file => /\.(mp4|mov|webm|mkv)$/i.test(file.name || file.url || ""));
  const hasLog = attachments.some(file => /\.(log|txt|zip|rar|7z)$/i.test(file.name || file.url || "")) || /\blog\b/.test(content);
  const hasBenchmark = /benchmark|fps|msi afterburner|frametime|3dmark/.test(content);
  const checks = [
    `[${hasImage ? "x" : " "}] Print`,
    `[${hasVideo ? "x" : " "}] Video`,
    `[${hasLog ? "x" : " "}] Log`,
    `[${hasBenchmark ? "x" : " "}] Benchmark`,
    `[${!attachments.length && !hasBenchmark && !hasLog ? "x" : " "}] Nenhuma`
  ].join("  ");
  const details = attachments.length
    ? attachments.map(file => file.url).slice(0, 8).join(", ")
    : "Nao informado";
  return { checks, details };
}

function formatReportDate(value) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(new Date(value));
}

function formatReportTime(value) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatTicketDuration(start, end) {
  if (!start) return "Nao informado";
  const totalMinutes = Math.max(0, Math.round((end - start) / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours) return `${hours}h ${minutes}min`;
  return `${minutes}min`;
}

function validateTicketPanel(guild, panel, channel) {
  const errors = [];
  if (!channel?.isTextBased?.()) errors.push("canal do painel invalido ou inacessivel");
  const permissions = channel?.permissionsFor?.(guild.members.me);
  if (channel && !permissions?.has(PermissionsBitField.Flags.SendMessages)) errors.push(`sem permissao para enviar mensagens em ${channel}`);
  if (channel && !permissions?.has(PermissionsBitField.Flags.EmbedLinks)) errors.push(`sem permissao de Enviar Links/Embeds em ${channel}`);
  if (!panel.useButton && !(panel.useSelectMenu && panel.selectOptions?.length)) errors.push("ative botao ou menu de selecao");
  if (panel.useSelectMenu && !panel.selectOptions?.length) errors.push("adicione pelo menos uma opcao ao menu de selecao");

  const staffRoles = panel.staffRoleIds?.length ? panel.staffRoleIds : (panel.staffRoleId ? [panel.staffRoleId] : []);
  const missingRoles = staffRoles.filter(roleId => !guild.roles.cache.has(roleId));
  if (missingRoles.length) errors.push(`cargo staff nao encontrado: ${missingRoles.join(", ")}`);
  if (panel.categoryId && !guild.channels.cache.get(panel.categoryId)) errors.push("categoria configurada nao existe");
  for (const option of panel.selectOptions || []) {
    if (option.categoryId && !guild.channels.cache.get(option.categoryId)) errors.push(`categoria da opcao "${option.title}" nao existe`);
    const optionMissingRoles = (option.roleIds || []).filter(roleId => !guild.roles.cache.has(roleId));
    if (optionMissingRoles.length) errors.push(`cargo staff da opcao "${option.title}" nao encontrado: ${optionMissingRoles.join(", ")}`);
  }
  if (panel.bannerImage && !isValidImageUrl(panel.bannerImage)) errors.push("banner tem URL invalida");
  if (panel.thumbnailImage && !isValidImageUrl(panel.thumbnailImage)) errors.push("thumbnail tem URL invalida");
  return errors;
}

function findExistingTicket(config, ownerId, panel) {
  return Object.entries(config.tickets || {}).find(([, data]) => {
    if (!data?.open || data.ownerId !== ownerId) return false;
    return panel.ticketLimit === "panel" ? data.panelId === panel.id : true;
  });
}

function applyTicketOption(panel, option) {
  if (!option) return panel;
  return {
    ...panel,
    selectedOptionId: option.id,
    categoryId: option.categoryId || panel.categoryId,
    useTopic: option.categoryId ? false : panel.useTopic,
    staffRoleIds: option.roleIds?.length ? option.roleIds : panel.staffRoleIds,
    staffRoleId: option.roleIds?.[0] || panel.staffRoleId,
    channelPrefix: option.channelPrefix || panel.channelPrefix || option.title || "ticket",
    internalEmbed: option.embed ? { color: option.embed.color || panel.color, items: [{ id: `option_${option.id}`, type: "text", title: option.embed.title || option.title, description: option.embed.description || option.description || "" }] } : panel.internalEmbed,
    openMessage: option.embed?.description || panel.openMessage
  };
}

function buildTranscript(messages, meta) {
  const header = [
    `Canal: #${meta.channel.name} (${meta.channel.id})`,
    `Dono: ${meta.ticket.ownerId}`,
    `Fechado por: ${meta.closedBy.tag} (${meta.closedBy.id})`,
    `Motivo: ${meta.reason}`,
    ""
  ].join("\n");
  const body = messages.map(msg => {
    const attachments = msg.attachments?.size
      ? `\nAnexos: ${msg.attachments.map(attachment => attachment.url).join(", ")}`
      : "";
    const embeds = msg.embeds?.length ? `\nEmbeds: ${msg.embeds.length}` : "";
    return `[${msg.createdAt.toISOString()}] ${msg.author.tag} (${msg.author.id}): ${msg.cleanContent || "(sem texto)"}${attachments}${embeds}`;
  }).join("\n\n");
  return `${header}${body || "Sem mensagens."}`;
}

function isValidImageUrl(value) {
  return /^https?:\/\/\S+\.(png|jpe?g|gif|webp)(\?\S*)?$/i.test(String(value || "")) || /^https?:\/\/(?:cdn|media)\.discordapp\./i.test(String(value || ""));
}

function buildPrettyTicketChannelName(panel, user, number, option) {
  const choiceName = option?.title || panel.channelPrefix || panel.name || panel.title || "ticket";
  const userName = user?.globalName || user?.username || "usuario";
  return ["\uD83D\uDCCC", cleanTicketNamePart(choiceName), cleanTicketNamePart(userName), `N\u00BA${Number(number) || number}`]
    .filter(Boolean)
    .join("\u30FB")
    .slice(0, 100);
}

function buildTicketChannelName(panel, user, number, option) {
  const choiceName = option?.title || panel.channelPrefix || panel.name || panel.title || "ticket";
  const userName = user?.globalName || user?.username || "usuario";
  return [`📌`, cleanTicketNamePart(choiceName), cleanTicketNamePart(userName), `Nº${Number(number) || number}`]
    .filter(Boolean)
    .join(" • ")
    .slice(0, 100);
}

function buildSafeTicketChannelName(panel, user, number, option) {
  const choiceName = option?.title || panel.channelPrefix || panel.name || panel.title || "ticket";
  const userName = user?.globalName || user?.username || "usuario";
  return [
    "ticket",
    sanitizeChannelPrefix(choiceName),
    sanitizeChannelPrefix(userName),
    `n-${Number(number) || number}`
  ].filter(Boolean).join("-").slice(0, 100);
}

function cleanTicketNamePart(value) {
  return String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[<>#@:]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32);
}

function sanitizeChannelPrefix(value) {
  return String(value || "ticket")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24) || "ticket";
}

function ticketOpenedReply(interaction, channel, config) {
  const embed = new EmbedBuilder()
    .setColor(normalizeColor(config.menuColor))
    .setDescription(`${interaction.user}, seu atendimento foi iniciado!`);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel("Ir para o ticket")
      .setStyle(ButtonStyle.Link)
      .setURL(`https://discord.com/channels/${interaction.guild.id}/${channel.id}`)
  );

  return { content: null, embeds: [embed], components: [row] };
}

async function deleteTicket(interaction) {
  const config = getGuildConfig(interaction.guild.id);
  const ticket = config.tickets[interaction.channel.id];
  if (!isTicketStaff(interaction.member, config, ticket?.panelId)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode deletar.", flags: MessageFlags.Ephemeral });
  await interaction.reply("Deletando ticket em 5 segundos...");
  setTimeout(() => interaction.channel.delete("Ticket deletado").catch(() => null), 5000);
}

module.exports = {
  claimTicket,
  closeTicket,
  deleteTicket,
  addTicketMember,
  buildTicketEmbed,
  getTicketPanel,
  openTicket,
  sendTicketPanel,
  transferTicket
};
