const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
  StringSelectMenuBuilder
} = require("discord.js");
const { getGuildConfig, saveGuildConfig } = require("../../database/guildStore");
const { normalizeColor, safeChannel } = require("../../utils/discord");
const { isTicketStaff } = require("../../utils/permissions");
const { logEmbed, sendLog, userLogEmbed } = require("../../utils/logs");

const TICKET_CHANNEL_PERMISSIONS = [
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.ReadMessageHistory
];
const EMBED_SEPARATOR_LINE = "\u2501".repeat(34);

function getTicketScopeFromInteraction(interaction) {
  return String(interaction.customId || "").startsWith("salesTicket:") ? "sales" : "ticket";
}

function getScopedTicketConfig(config, scope = "ticket") {
  if (scope === "sales") {
    return {
      root: config.sales?.ticket || {},
      panels: config.sales?.ticketPanels || {},
      tickets: config.sales?.tickets || {},
      feedback: config.sales?.feedback || {},
      reports: config.sales?.reports || {},
      logType: "ticket"
    };
  }
  return {
    root: config.ticket || {},
    panels: config.ticketPanels || {},
    tickets: config.tickets || {},
    feedback: config.feedback || {},
    reports: config.reports || {},
    logType: "ticket"
  };
}

function mutateScopedTicketConfig(cfg, scope, callback) {
  if (scope === "sales") {
    cfg.sales.ticket = cfg.sales.ticket || {};
    cfg.sales.ticketPanels = cfg.sales.ticketPanels || {};
    cfg.sales.tickets = cfg.sales.tickets || {};
    return callback({
      root: cfg.sales.ticket,
      panels: cfg.sales.ticketPanels,
      tickets: cfg.sales.tickets,
      feedback: cfg.sales.feedback || {},
      reports: cfg.sales.reports || {}
    });
  }
  cfg.ticketPanels = cfg.ticketPanels || {};
  cfg.tickets = cfg.tickets || {};
  return callback({
    root: cfg.ticket,
    panels: cfg.ticketPanels,
    tickets: cfg.tickets,
    feedback: cfg.feedback || {},
    reports: cfg.reports || {}
  });
}

function isScopedTicketStaff(member, config, panelId = null, scope = "ticket") {
  const scoped = getScopedTicketConfig(config, scope);
  const panel = panelId ? scoped.panels[panelId] : null;
  const roleIds = panel
    ? [...(panel.staffRoleIds || []), panel.staffRoleId].filter(Boolean)
    : [scoped.root.staffRoleId].filter(Boolean);
  return roleIds.some(roleId => member.roles.cache.has(roleId));
}

function countCategoryChildren(guild, categoryId) {
  if (!categoryId) return 0;
  return guild.channels.cache.filter(ch => ch.parentId === categoryId).size;
}

function resolveTicketCategoryParentId(guild, panel, fallbackParentId) {
  const primaryCategoryId = panel?.categoryId || null;
  if (!primaryCategoryId) return fallbackParentId || undefined;
  const primaryCount = countCategoryChildren(guild, primaryCategoryId);
  if (primaryCount < 50) return primaryCategoryId;
  const reserveCategoryId = panel?.reserveCategoryId || null;
  if (reserveCategoryId) return reserveCategoryId;
  return primaryCategoryId;
}

async function sendTicketPanel(interaction, config) {
  const scope = getTicketScopeFromInteraction(interaction);
  const scoped = getScopedTicketConfig(config, scope);
  const panel = getTicketPanel(config, scoped.root.selectedPanelId, scope);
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
        .setCustomId(`${scope === "sales" ? "salesTicket" : "ticket"}:open:${panel.id}`)
        .setPlaceholder("Selecione uma opção...")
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
      .setCustomId(`${scope === "sales" ? "salesTicket" : "ticket"}:openButton:${panel.id}`)
      .setLabel(button.label || "Abrir Ticket")
      .setStyle(buttonStyle(button.color));
    const emoji = cleanEmoji(button.emoji);
    if (emoji) builder.setEmoji(emoji);
    components.push(new ActionRowBuilder().addComponents(builder));
  }

  const sent = await channel.send({ embeds: [embed], components }).catch(error => ({ error }));
  if (sent?.error) {
    return interaction.reply({ content: `Não consegui enviar o painel: ${sent.error.message}`, flags: MessageFlags.Ephemeral });
  }
  return interaction.reply({ content: `Painel enviado em ${channel}.`, flags: MessageFlags.Ephemeral });
}

async function openTicket(interaction) {
  const scope = getTicketScopeFromInteraction(interaction);
  const config = getGuildConfig(interaction.guild.id);
  const scoped = getScopedTicketConfig(config, scope);
  const panelId = interaction.customId.split(":")[2] || scoped.root.selectedPanelId;
  const basePanel = getTicketPanel(config, panelId, scope);
  const optionId = interaction.isStringSelectMenu?.() ? interaction.values?.[0] : null;
  const option = optionId ? (basePanel.selectOptions || []).find(item => item.id === optionId) : null;
  const product = scope === "sales" ? findSaleProduct(config, basePanel, option) : null;
  const panel = applySaleTicketPlacement(applyTicketOption(basePanel, option), product);
  const existing = findExistingTicket(config, interaction.user.id, panel, scope);
  if (existing) return interaction.reply({ content: `Você já tem um ticket aberto: <#${existing[0]}>`, flags: MessageFlags.Ephemeral });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const updated = saveGuildConfig(interaction.guild.id, cfg => {
    mutateScopedTicketConfig(cfg, scope, scoped => { scoped.root.counter = (scoped.root.counter || 0) + 1; });
  });
  const updatedScoped = getScopedTicketConfig(updated, scope);
  const number = String(updatedScoped.root.counter || 0).padStart(4, "0");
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
  const ticketChannelName = buildPrettyTicketChannelName(panel, interaction.user, number, option, product);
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
    const parentCategoryId = resolveTicketCategoryParentId(interaction.guild, panel, interaction.channel?.parentId);
    channel = await interaction.guild.channels.create({
      name: ticketChannelName,
      type: ChannelType.GuildText,
      parent: parentCategoryId,
      permissionOverwrites: overwrites,
      topic: `Ticket de ${interaction.user.tag} (${interaction.user.id})`
    }).catch(() => interaction.guild.channels.create({
      name: buildSafeTicketChannelName(panel, interaction.user, number, option, product),
      type: ChannelType.GuildText,
      parent: parentCategoryId,
      permissionOverwrites: overwrites,
      topic: `Ticket de ${interaction.user.tag} (${interaction.user.id})`
    }).catch(error => ({ error })));
  }

  if (channel?.error) {
    return interaction.editReply({ content: `Não consegui abrir o ticket: ${channel.error.message}` });
  }

  const ticketData = { type: scope, ownerId: interaction.user.id, panelId: panel.id, optionId: option?.id || null, productId: product?.id || null, open: true, claimedBy: null, createdAt: Date.now() };
  saveGuildConfig(interaction.guild.id, cfg => {
    mutateScopedTicketConfig(cfg, scope, scoped => { scoped.tickets[channel.id] = ticketData; });
  });

  const embed = buildInternalTicketEmbed(panel, config, {
    ticket: ticketData,
    owner: interaction.member || interaction.user,
    option
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${scope === "sales" ? "salesTicket" : "ticket"}:claim`).setLabel("Assumir").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${scope === "sales" ? "salesTicket" : "ticket"}:addMember`).setLabel("Adicionar Membro").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${scope === "sales" ? "salesTicket" : "ticket"}:transfer`).setLabel("Repassar Ticket").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${scope === "sales" ? "salesTicket" : "ticket"}:close`).setLabel("Fechar").setStyle(ButtonStyle.Danger)
  );
  const staffMentions = staffRoles.map(roleId => `<@&${roleId}>`).join(" ");
  const controlMessage = await channel.send({ content: `${interaction.user}${staffMentions ? ` ${staffMentions}` : ""}`, embeds: [embed], components: [row] }).catch(() => null);
  if (controlMessage?.id) {
    saveGuildConfig(interaction.guild.id, cfg => {
      mutateScopedTicketConfig(cfg, scope, scoped => {
        if (scoped.tickets[channel.id]) scoped.tickets[channel.id].controlMessageId = controlMessage.id;
      });
    });
  }
  const automaticEmbed = buildTicketAutomaticMessageEmbed(panel, config);
  if (automaticEmbed) await channel.send({ embeds: [automaticEmbed] }).catch(() => null);
  if (scope === "sales") await sendSalePaymentMessage(channel, interaction, config, basePanel, option, ticketData).catch(() => null);
  await interaction.editReply(ticketOpenedReply(interaction, channel, config));
  return sendLog(interaction.guild, "ticket", userLogEmbed("Ticket aberto", interaction.member || interaction.user, [
    `Ticket: ${channel}`,
    `Painel: **${basePanel.name || basePanel.title || "Ticket"}**`,
    option ? `Opção: **${option.title}**` : null,
    `Horário: <t:${Math.floor(Date.now() / 1000)}:T>`
  ], config.menuColor));
}

async function sendSalePaymentMessage(channel, interaction, config, panel, option = null, ticket = null) {
  const product = findSaleProduct(config, panel, option);
  const saleCategoryId = config.sales?.channels?.saleCategoryId;
  const isSaleCategory = saleCategoryId && (panel.categoryId === saleCategoryId || option?.categoryId === saleCategoryId);
  if (!product && !isSaleCategory) return;

  const sales = config.sales || {};
  const pix = sales.pix || {};
  if (sales.autoMessage?.enabled !== false && sales.autoMessage?.message) {
    await channel.send({ embeds: [new EmbedBuilder().setTitle("Compra iniciada").setDescription(String(sales.autoMessage.message).slice(0, 4096)).setColor(normalizeColor(config.menuColor))] }).catch(() => null);
  }

  if (!product) {
    await channel.send({ content: "Nenhum produto foi vinculado a este canal de venda. Avise a equipe." }).catch(() => null);
    return;
  }

  if (product.paymentMode === "budget" || product.sendQrCode === false) {
    const embed = new EmbedBuilder()
      .setTitle("Orçamento solicitado")
      .setColor(normalizeColor(product.embed?.color || config.menuColor))
      .setDescription([
        `Produto: **${product.name}**`,
        `Cliente: <@${ticket?.ownerId || interaction.user.id}>`,
        "",
        "A equipe administrativa vai definir o valor deste atendimento.",
        "Quando o valor for informado, o bot envia o Pix neste ticket."
      ].join("\n"));
    if (product.embed?.thumbnail) embed.setThumbnail(product.embed.thumbnail);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("salesTicket:setBudget").setLabel("Definir Valor").setStyle(ButtonStyle.Success)
    );
    await channel.send({ embeds: [embed], components: [row] }).catch(() => null);
    return;
  }

  if (pix.mode === "mercadopago") {
    await sendMercadoPagoPix(channel, interaction, config, product);
    return;
  }

  await sendManualPix(channel, config, product);
}

async function sendManualPix(channel, config, product) {
  const pix = config.sales?.pix || {};
  const embed = new EmbedBuilder()
    .setTitle("Pagamento via Pix")
    .setColor(normalizeColor(product.embed?.color || config.menuColor))
    .setDescription([
      `Produto: **${product.name}**`,
      `Valor: **${formatCurrency(product.price)}**`,
      "",
      `Chave Pix: ${pix.manualKey ? `\`${pix.manualKey}\`` : "`não configurada`"}`,
      pix.manualMessage || "Envie o comprovante após o pagamento."
    ].join("\n"));
  if (product.embed?.thumbnail) embed.setThumbnail(product.embed.thumbnail);
  await channel.send({ embeds: [embed] }).catch(() => null);
}

async function sendSalePaymentForAmount(interaction, amount) {
  const config = getGuildConfig(interaction.guild.id);
  const ticket = config.sales?.tickets?.[interaction.channel.id] || config.tickets?.[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal não é um ticket de venda aberto.", flags: MessageFlags.Ephemeral });
  if (!isScopedTicketStaff(interaction.member, config, ticket.panelId, ticket.type === "sales" ? "sales" : "ticket")) return interaction.reply({ content: "Apenas a equipe deste ticket pode definir o valor.", flags: MessageFlags.Ephemeral });
  const product = config.sales?.products?.[ticket.productId];
  if (!product) return interaction.reply({ content: "Produto não encontrado para este ticket.", flags: MessageFlags.Ephemeral });
  const pricedProduct = {
    ...product,
    price: amount,
    name: `${product.name} - Orçamento`
  };
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (config.sales?.pix?.mode === "mercadopago") await sendMercadoPagoPix(interaction.channel, interaction, config, pricedProduct);
  else await sendManualPix(interaction.channel, config, pricedProduct);
  saveGuildConfig(interaction.guild.id, cfg => {
    const store = ticket.type === "sales" ? cfg.sales?.tickets : cfg.tickets;
    if (store?.[interaction.channel.id]) {
      store[interaction.channel.id].budgetAmount = amount;
      store[interaction.channel.id].budgetSetBy = interaction.user.id;
      store[interaction.channel.id].budgetSetAt = Date.now();
    }
  });
  return interaction.editReply(`Valor definido: **${formatCurrency(amount)}**. O pagamento foi enviado no ticket.`);
}

async function archiveSaleTicket(interaction, config, ticket, product, reason, transcript) {
  const logs = product.saleLogs || {};
  await renameSaleTicketChannel(interaction.channel, ticket, product, "closed").catch(() => null);
  if (interaction.channel.setParent && logs.closedCategoryId) {
    await interaction.channel.setParent(logs.closedCategoryId, { lockPermissions: false }).catch(() => null);
  }

  if (interaction.channel.permissionOverwrites?.edit) {
    await interaction.channel.permissionOverwrites.edit(ticket.ownerId, {
      ViewChannel: false,
      SendMessages: false
    }).catch(() => null);
  }

  if (interaction.channel.members?.remove) {
    await interaction.channel.members.remove(ticket.ownerId).catch(() => null);
  }

  if (interaction.channel.setLocked) await interaction.channel.setLocked(true).catch(() => null);
  if (interaction.channel.setArchived) await interaction.channel.setArchived(true).catch(() => null);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("salesTicket:reopen").setLabel("Reabrir Ticket").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("salesTicket:delete").setLabel("Deletar").setStyle(ButtonStyle.Danger)
  );
  const embed = new EmbedBuilder()
    .setTitle("Ticket de venda arquivado")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      `Produto: **${product.name}**`,
      `Dono: <@${ticket.ownerId}>`,
      `Motivo: **${reason.slice(0, 300)}**`,
      "",
      "O cliente foi removido e apenas a equipe autorizada consegue revisar este ticket. Use o botão abaixo para reabrir."
    ].join("\n"));
  await interaction.channel.send({
    embeds: [embed],
    components: [row],
    files: [{ attachment: Buffer.from(transcript, "utf8"), name: `${interaction.channel.name}-transcript.txt` }]
  }).catch(() => null);
  await interaction.editReply(`Ticket de venda fechado e movido para a categoria de arquivados. Motivo: **${reason.slice(0, 120)}**`);
}

async function reopenTicket(interaction) {
  let scope = getTicketScopeFromInteraction(interaction);
  const config = getGuildConfig(interaction.guild.id);
  let ticket = getScopedTicketConfig(config, scope).tickets[interaction.channel.id];
  if (!ticket && scope === "ticket" && config.sales?.tickets?.[interaction.channel.id]) {
    scope = "sales";
    ticket = config.sales.tickets[interaction.channel.id];
  }
  if (!ticket || ticket.open) return interaction.reply({ content: "Este ticket não está fechado.", flags: MessageFlags.Ephemeral });
  if (!isScopedTicketStaff(interaction.member, config, ticket.panelId, ticket.type === "sales" ? "sales" : "ticket")) {
    return interaction.reply({ content: "Apenas a equipe configurada pode reabrir este ticket.", flags: MessageFlags.Ephemeral });
  }

  const panel = getTicketPanel(config, ticket.panelId, scope);
  const product = scope === "sales" ? (config.sales?.products?.[ticket.productId] || findSaleProduct(config, panel, null)) : null;
  const logs = product?.saleLogs || {};
  await interaction.deferReply();

  saveGuildConfig(interaction.guild.id, cfg => {
    mutateScopedTicketConfig(cfg, scope, scoped => {
      if (!scoped.tickets[interaction.channel.id]) return;
      scoped.tickets[interaction.channel.id].open = true;
      scoped.tickets[interaction.channel.id].reopenedAt = Date.now();
      scoped.tickets[interaction.channel.id].reopenedBy = interaction.user.id;
    });
  });

  if (interaction.channel.setArchived) await interaction.channel.setArchived(false).catch(() => null);
  if (interaction.channel.setLocked) await interaction.channel.setLocked(false).catch(() => null);
  if (interaction.channel.setParent && logs.openCategoryId) {
    await interaction.channel.setParent(logs.openCategoryId, { lockPermissions: false }).catch(() => null);
  }
  if (product) await renameSaleTicketChannel(interaction.channel, ticket, product, "open").catch(() => null);
  await grantTicketAccess(interaction.channel, ticket.ownerId);
  await interaction.editReply(`Ticket reaberto e acesso devolvido para <@${ticket.ownerId}>.`);
  return interaction.channel.send(`Ticket reaberto por ${interaction.user}. <@${ticket.ownerId}> voltou a ter acesso.`).catch(() => null);
}

function findSaleProduct(config, panel, option = null) {
  const selectedProduct = config.sales?.products?.[config.sales?.selectedProductId];
  if (option?.id && selectedProduct?.saleOptionId === option.id) return selectedProduct;
  if (!option?.id && selectedProduct?.salePanelId === panel.id && !selectedProduct?.saleOptionId) return selectedProduct;

  const products = Object.values(config.sales?.products || {}).reverse();
  if (option?.id) {
    const optionProduct = products.find(product => product.saleOptionId === option.id);
    if (optionProduct) return optionProduct;
  }
  return products.find(product => product.salePanelId === panel.id && !product.saleOptionId) || null;
}

function applySaleTicketPlacement(panel, product = null) {
  const logs = product?.saleLogs || {};
  if (!product) return panel;
  if (logs.ticketMode === "topic") {
    return { ...panel, useTopic: true };
  }
  return { ...panel, categoryId: logs.openCategoryId || panel.categoryId, useTopic: false };
}

async function sendMercadoPagoPix(channel, interaction, config, product) {
  const token = config.sales?.pix?.mercadoPagoToken;
  if (!token) {
    await channel.send("Token do Mercado Pago não configurado. Avise a equipe.").catch(() => null);
    return;
  }

  const payment = await createMercadoPagoPayment(token, interaction, product).catch(error => ({ error: error?.message || "erro desconhecido" }));
  if (payment?.error) {
    await channel.send(`Não consegui gerar o Pix do Mercado Pago agora. Motivo: \`${String(payment.error).slice(0, 180)}\``).catch(() => null);
    return;
  }
  const data = payment?.point_of_interaction?.transaction_data;
  if (!payment?.id || !data?.qr_code) {
    const detail = payment?.status_detail || payment?.message || "resposta sem QR Code";
    await channel.send(`Não consegui gerar o Pix do Mercado Pago agora. Motivo: \`${String(detail).slice(0, 180)}\``).catch(() => null);
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle("Pix Mercado Pago")
    .setColor(normalizeColor(product.embed?.color || config.menuColor))
    .setDescription([
      `Produto: **${product.name}**`,
      `Valor: **${formatCurrency(product.price)}**`,
      "",
      "Use o QR Code ou o copia e cola abaixo para pagar.",
      `\`\`\`${String(data.qr_code).slice(0, 1800)}\`\`\``
    ].join("\n"))
    .setFooter({ text: `Pagamento ${payment.id}` });

  const files = [];
  if (data.qr_code_base64) {
    const buffer = Buffer.from(data.qr_code_base64, "base64");
    files.push(new AttachmentBuilder(buffer, { name: `pix-${payment.id}.png` }));
    embed.setImage(`attachment://pix-${payment.id}.png`);
  }
  const paymentMessage = await channel.send({ embeds: [embed], files }).catch(() => null);
  scheduleMercadoPagoCheck(channel, interaction.guild, config, token, payment.id, product, paymentMessage?.id || null);
}

async function createMercadoPagoPayment(token, interaction, product) {
  const amount = Number(product.price);
  if (!Number.isFinite(amount) || amount <= 0) return { error: "valor do produto invalido" };
  const response = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": `${interaction.guild.id}-${interaction.user.id}-${Date.now()}`
    },
    body: JSON.stringify({
      transaction_amount: amount,
      description: product.name,
      payment_method_id: "pix",
      external_reference: `${interaction.guild.id}:${interaction.user.id}:${product.id}`,
      payer: {
        email: `${interaction.user.id}@noxdiscord.com`,
        first_name: interaction.user.username || "Discord"
      }
    })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const cause = Array.isArray(body.cause) ? body.cause.find(item => item?.description || item?.code) : null;
    return {
      error: cause?.description || body.message || body.error || `HTTP ${response.status}`,
      status: response.status,
      body
    };
  }
  return body;
}

function scheduleMercadoPagoCheck(channel, guild, config, token, paymentId, product, paymentMessageId = null, attempt = 0) {
  if (attempt >= 40) {
    const pendingId = config.sales?.channels?.pendingChannelId;
    const pendingChannel = safeChannel(guild, pendingId);
    if (pendingChannel?.isTextBased?.()) {
      pendingChannel.send(`Pagamento pendente/cancelado: **${product.name}** no ticket ${channel}. ID: \`${paymentId}\``).catch(() => null);
    }
    return;
  }

  setTimeout(async () => {
    const payment = await fetchMercadoPagoPayment(token, paymentId).catch(() => null);
    if (payment?.status === "approved") {
      saveGuildConfig(guild.id, cfg => {
        const stored = cfg.sales?.products?.[product.id];
        if (stored && Number(stored.stock || 0) > 0) stored.stock = Number(stored.stock || 0) - 1;
      });
      if (paymentMessageId) {
        const message = await channel.messages.fetch(paymentMessageId).catch(() => null);
        if (message) await message.delete().catch(() => null);
      }
      await channel.send({ embeds: [buildSaleConfirmationEmbed(config, product, paymentId)] }).catch(() => null);
      await grantSalesPaymentRole(channel, guild).catch(() => null);
      const approvalsId = config.sales?.channels?.approvalsChannelId;
      const approvalsChannel = safeChannel(guild, approvalsId);
      if (approvalsChannel?.isTextBased?.()) {
        approvalsChannel.send(`Pagamento aprovado: **${product.name}** no ticket ${channel}. ID: \`${paymentId}\``).catch(() => null);
      }
      return;
    }
    scheduleMercadoPagoCheck(channel, guild, config, token, paymentId, product, paymentMessageId, attempt + 1);
  }, 30_000);
}

async function grantSalesPaymentRole(channel, guild) {
  const latestConfig = getGuildConfig(guild.id);
  const ticket = latestConfig.sales?.tickets?.[channel.id];
  if (!ticket?.ownerId || !ticket?.panelId) return;
  const panel = latestConfig.sales?.ticketPanels?.[ticket.panelId];
  const paymentRoleId = panel?.paymentRoleId;
  if (!paymentRoleId) return;

  const member = await guild.members.fetch(ticket.ownerId).catch(() => null);
  if (!member) return;
  const role = guild.roles.cache.get(paymentRoleId);
  if (!role) return;
  if (member.roles.cache.has(paymentRoleId)) return;
  await member.roles.add(role, "Cargo automático após pagamento aprovado no ticket de venda").catch(() => null);
}

function buildSaleConfirmationEmbed(config, product, paymentId = null) {
  const data = product.confirmationEmbed || {};
  const description = String(data.description || "Pagamento aprovado. A equipe dará continuidade ao atendimento.").replaceAll("{produto}", product.name).replaceAll("{valor}", formatCurrency(product.price)).replaceAll("{pagamento}", paymentId ? String(paymentId) : "");
  const embed = new EmbedBuilder()
    .setTitle(String(data.title || "Pagamento confirmado").slice(0, 256))
    .setColor(normalizeColor(data.color || product.embed?.color || config.menuColor))
    .setDescription(description.slice(0, 4096))
    .setTimestamp();
  if (data.thumbnail) embed.setThumbnail(data.thumbnail);
  if (data.image) embed.setImage(data.image);
  return embed;
}

async function fetchMercadoPagoPayment(token, paymentId) {
  const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) return null;
  return response.json();
}

function legacyGetTicketPanel(config, panelId) {
  const panels = config.ticketPanels || {};
  if (panelId && panels[panelId]) return { id: panelId, ...panels[panelId] };
  if (config.ticket.selectedPanelId && panels[config.ticket.selectedPanelId]) {
    return { id: config.ticket.selectedPanelId, ...panels[config.ticket.selectedPanelId] };
  }

  return {
    id: "default",
    name: "Ticket padrão",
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

function getTicketPanel(config, panelId, scope = "ticket") {
  const scoped = getScopedTicketConfig(config, scope);
  const panels = scoped.panels || {};
  const root = scoped.root || {};
  if (panelId && panels[panelId]) return { id: panelId, ...panels[panelId] };
  if (root.selectedPanelId && panels[root.selectedPanelId]) {
    return { id: root.selectedPanelId, ...panels[root.selectedPanelId] };
  }

  return {
    id: "default",
    name: scope === "sales" ? "Ticket de venda padrão" : "Ticket padrão",
    categoryId: root.categoryId,
    panelChannelId: root.panelChannelId,
    staffRoleId: root.staffRoleId,
    staffRoleIds: root.staffRoleId ? [root.staffRoleId] : [],
    logChannelId: root.logChannelId,
    title: root.title,
    description: root.description,
    color: root.color,
    image: root.image,
    bannerImage: root.bannerImage || root.image,
    thumbnailImage: root.thumbnailImage || null,
    openMessage: root.openMessage,
    automaticMessage: root.automaticMessage || defaultTicketAutomaticMessage(),
    ticketLimit: root.ticketLimit || "global"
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
    `**Assumido por:** ${ticket.claimedBy ? `<@${ticket.claimedBy}>` : "`Ninguém`"}`,
    `**Pedido por:** ${ticket.ownerId ? `<@${ticket.ownerId}>` : "`N/A`"}`,
    option ? `**Opção selecionada:** \`${option.title || "Opção"}\`` : null,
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
  const embed = new EmbedBuilder()
    .setTitle(String(automaticMessage.title || "Assistente Virtual da Nox").slice(0, 256))
    .setDescription(description.slice(0, 4096))
    .setColor(normalizeColor(automaticMessage.color || panel.color || config.menuColor));
  if (automaticMessage.thumbnail) embed.setThumbnail(automaticMessage.thumbnail);
  if (automaticMessage.image) embed.setImage(automaticMessage.image);
  return embed;
}

function defaultTicketAutomaticMessage() {
  return {
    enabled: true,
    title: "Assistente Virtual da Nox",
    description: "Olá, sou o Assistente Virtual da Nox.\n\nTenho algumas perguntas para te fazer. Elas precisam ser respondidas para agilizar seu atendimento.",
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
  const scope = getTicketScopeFromInteraction(interaction);
  const config = getGuildConfig(interaction.guild.id);
  const ticket = getScopedTicketConfig(config, scope).tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal não é um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (!isScopedTicketStaff(interaction.member, config, ticket.panelId, scope)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode assumir.", flags: MessageFlags.Ephemeral });
  const updated = saveGuildConfig(interaction.guild.id, cfg => {
    mutateScopedTicketConfig(cfg, scope, scoped => { scoped.tickets[interaction.channel.id].claimedBy = interaction.user.id; });
  });
  await updateTicketControlMessage(interaction, updated, getScopedTicketConfig(updated, scope).tickets[interaction.channel.id], interaction.message);
  await interaction.reply(`${interaction.user} assumiu este ticket.`);
  return sendLog(interaction.guild, "ticket", userLogEmbed("Ticket assumido", interaction.member || interaction.user, [
    `Ticket: ${interaction.channel}`,
    `Assumido em: <t:${Math.floor(Date.now() / 1000)}:T>`
  ], config.menuColor));
}

async function closeTicket(interaction, reason = "Sem motivo informado.", reportFields = {}, scopeOverride = null) {
  const scope = scopeOverride || getTicketScopeFromInteraction(interaction);
  const config = getGuildConfig(interaction.guild.id);
  const ticket = getScopedTicketConfig(config, scope).tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal não é um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (interaction.user.id !== ticket.ownerId && !isScopedTicketStaff(interaction.member, config, ticket.panelId, scope)) {
    return interaction.reply({ content: "Você não pode fechar este ticket.", flags: MessageFlags.Ephemeral });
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
    : "Não foi possível gerar transcript.";

  saveGuildConfig(interaction.guild.id, cfg => {
    mutateScopedTicketConfig(cfg, scope, scoped => {
      scoped.tickets[interaction.channel.id].open = false;
      scoped.tickets[interaction.channel.id].closedAt = Date.now();
      scoped.tickets[interaction.channel.id].closedBy = interaction.user.id;
      scoped.tickets[interaction.channel.id].closeReason = reason;
    });
  });

  const panel = getTicketPanel(config, ticket.panelId, scope);
  const feedbackInTicket = await requestTicketFeedback(interaction, config, ticket);
  await sendTicketReport(interaction, config, ticket, transcript, messages, reason, reportFields);

  const saleProduct = scope === "sales" ? (config.sales?.products?.[ticket.productId] || findSaleProduct(config, panel, null)) : null;
  if (saleProduct?.saleLogs?.closeMode !== "delete" && saleProduct?.saleLogs?.closedCategoryId) {
    await archiveSaleTicket(interaction, config, ticket, saleProduct, reason, transcript);
    return;
  }

  if (interaction.channel.permissionOverwrites?.edit) {
    await interaction.channel.permissionOverwrites.edit(ticket.ownerId, {
      SendMessages: false,
      ViewChannel: feedbackInTicket ? true : false
    }).catch(() => null);
  }

  const deleteDelay = feedbackInTicket ? 120_000 : 10_000;
  await interaction.editReply(`Ticket fechado. Motivo: **${reason.slice(0, 120)}**\nEste canal será apagado em ${feedbackInTicket ? "2 minutos" : "10 segundos"}.`);

  const saleLogChannel = saleProduct?.saleLogs?.closeMode === "delete" ? saleProduct.saleLogs.logChannelId : null;
  const logChannel = safeChannel(interaction.guild, saleLogChannel || panel.logChannelId || config.logs.ticket || config.logs.basic);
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
  const scope = getTicketScopeFromInteraction(interaction);
  const config = getGuildConfig(interaction.guild.id);
  const ticket = getScopedTicketConfig(config, scope).tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal não é um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (!isScopedTicketStaff(interaction.member, config, ticket.panelId, scope)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode adicionar membros.", flags: MessageFlags.Ephemeral });

  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!member) return interaction.reply({ content: "Membro não encontrado neste servidor.", flags: MessageFlags.Ephemeral });

  await grantTicketAccess(interaction.channel, member.id);

  const response = `${member} foi adicionado ao ticket por ${interaction.user}.`;
  if (interaction.isAnySelectMenu?.()) return interaction.update({ content: response, components: [] });
  return interaction.reply({ content: response, flags: MessageFlags.Ephemeral });
}

async function transferTicket(interaction, targetId) {
  const scope = getTicketScopeFromInteraction(interaction);
  const config = getGuildConfig(interaction.guild.id);
  const ticket = getScopedTicketConfig(config, scope).tickets[interaction.channel.id];
  if (!ticket?.open) return interaction.reply({ content: "Este canal não é um ticket aberto.", flags: MessageFlags.Ephemeral });
  if (!isScopedTicketStaff(interaction.member, config, ticket.panelId, scope)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode repassar.", flags: MessageFlags.Ephemeral });

  const member = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!member) return interaction.reply({ content: "Administrador não encontrado neste servidor.", flags: MessageFlags.Ephemeral });
  if (!isScopedTicketStaff(member, config, ticket.panelId, scope)) return interaction.reply({ content: "Esse membro não possui um cargo autorizado neste ticket.", flags: MessageFlags.Ephemeral });

  const updated = saveGuildConfig(interaction.guild.id, cfg => {
    mutateScopedTicketConfig(cfg, scope, scoped => { scoped.tickets[interaction.channel.id].claimedBy = member.id; });
  });

  await grantTicketAccess(interaction.channel, member.id);

  if (interaction.isAnySelectMenu?.()) await interaction.update({ content: `${interaction.user} repassou este ticket para ${member}.`, components: [] });
  else await interaction.reply(`${interaction.user} repassou este ticket para ${member}.`);
  await updateTicketControlMessage(interaction, updated, getScopedTicketConfig(updated, scope).tickets[interaction.channel.id]);
  return sendLog(interaction.guild, "ticket", userLogEmbed("Ticket repassado", interaction.member || interaction.user, [
    `Ticket: ${interaction.channel}`,
    `Novo responsável: ${member}`,
    `Horário: <t:${Math.floor(Date.now() / 1000)}:T>`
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
  const scope = ticket.type === "sales" ? "sales" : getTicketScopeFromInteraction(interaction);
  const basePanel = getTicketPanel(config, ticket.panelId, scope);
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
  const scoped = getScopedTicketConfig(config, ticket.type === "sales" ? "sales" : "ticket");
  if (scoped.feedback?.enabled === false) return false;
  const owner = await interaction.client.users.fetch(ticket.ownerId).catch(() => null);
  if (!owner) return false;

  const row = feedbackRatingRow(interaction.guild.id, interaction.channel.id);
  const embed = new EmbedBuilder()
    .setTitle("Feedback do Atendimento")
    .setColor(normalizeColor(config.menuColor))
    .setDescription(scoped.feedback?.message || "Opa, sou Nox Assistente.\n\nGostaria de fazer um feedback do atendimento?")
    .setFooter({ text: "Clique em uma estrela para avaliar." })
    .setTimestamp();

  const dm = await owner.send({ embeds: [embed], components: [row] }).catch(() => null);
  if (dm) return false;

  const fallback = new EmbedBuilder()
    .setTitle("Feedback do Atendimento")
    .setColor(normalizeColor(config.menuColor))
    .setDescription(scoped.feedback?.fallbackMessage || "Opa, sou Nox Assistente.\n\nVi que sua DM está fechada. Gostaria de fazer um feedback do atendimento por aqui?")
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
  const scoped = getScopedTicketConfig(config, ticket.type === "sales" ? "sales" : "ticket");
  if (scoped.reports?.enabled === false || !scoped.reports?.channelId) return;
  const channel = safeChannel(interaction.guild, scoped.reports.channelId);
  if (!channel?.isTextBased?.()) return;

  const report = buildTicketReport(interaction, config, ticket, messages, reason, reportFields);
  const embed = new EmbedBuilder()
    .setTitle(ticket.type === "sales" ? "Relatorio de Venda" : "Relatorio de Ticket")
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
  const claimed = ticket.claimedBy ? `<@${ticket.claimedBy}>` : "Não assumido";
  const createdAt = ticket.createdAt ? `<t:${Math.floor(ticket.createdAt / 1000)}:F>` : "N/A";
  const closedAt = `<t:${Math.floor(Date.now() / 1000)}:F>`;
  const panel = getTicketPanel(config, ticket.panelId, ticket.type === "sales" ? "sales" : "ticket");
  const option = ticket.optionId ? (panel.selectOptions || []).find(item => item.id === ticket.optionId) : null;
  const ownerMention = `<@${ticket.ownerId}>`;
  const ownerTag = list.find(msg => msg.author.id === ticket.ownerId)?.author?.tag || ticket.ownerId;
  const technician = ticket.claimedBy ? `<@${ticket.claimedBy}> (${ticket.claimedBy})` : `${interaction.user.tag} (${interaction.user.id})`;
  const textMessages = userMessages
    .filter(msg => msg.author.id === ticket.ownerId)
    .map(msg => msg.cleanContent || msg.content || "")
    .filter(Boolean);
  const customerReport = textMessages.slice(0, 6).map(text => `- ${text.slice(0, 260)}`).join("\n") || "Não informado.";
  const evidence = detectTicketEvidence(list);
  const diagnosis = reportFields.diagnosis || "Não informado";
  const solution = reportFields.solution || "Não informado";
  const result = reportFields.result || "Não informado";
  const notes = reportFields.notes || "Não informado";
  const relevant = userMessages
    .map(msg => msg.cleanContent || msg.content || "")
    .filter(Boolean)
    .slice(-8);
  const summaryText = relevant.length
    ? relevant.map((text, index) => `${index + 1}. ${text.slice(0, 220)}`).join("\n")
    : "Não houve mensagens de texto suficientes para resumir.";

  const summary = [
    `Ticket: ${interaction.channel}`,
    `Dono: <@${ticket.ownerId}>`,
    `Assumido por: ${claimed}`,
    `Fechado por: ${interaction.user}`,
    `Criado em: ${createdAt}`,
    `Fechado em: ${closedAt}`,
    `Motivo: **${reason}**`,
    `Mensagens: **${list.length}** (${userMessages.length} usuários / ${botMessages.length} bot)`,
    option ? `Categoria/Opção: **${option.title}**` : null,
    "",
    "**Resumo automático**",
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
    ticket.type === "sales"
      ? "Tipo de atendimento: [ ] Suporte técnico  [x] Venda  [ ] Pós-venda  [ ] Reclamação"
      : "Tipo de atendimento: [x] Suporte técnico  [ ] Venda  [ ] Pós-venda  [ ] Reclamação",
    "",
    "2. DADOS DO CLIENTE",
    `Nome / Nick: ${ownerTag}`,
    `Discord / Contato: ${ownerMention} (${ticket.ownerId})`,
    "E-mail: Não informado",
    "Perfil do cliente: [ ] Novo  [ ] Recorrente  [ ] VIP",
    `Produto / Plano adquirido: ${option?.title || "Não informado"}`,
    "Sistema Operacional: Não informado",
    "Processador (CPU): Não informado",
    "Placa de video (GPU): Não informado",
    "Memória RAM: Não informado",
    "",
    "3. DESCRICAO DO PROBLEMA / SOLICITACAO",
    `Categoria: ${option?.title || "Outro"}`,
    "Jogo / Software afetado: Não informado",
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
    `Configurações verificadas: ${diagnosis}`,
    "Tweaks aplicados anteriormente: Não informado",
    "Conflitos / incompatibilidades: Não informado",
    "Ferramentas usadas: Não informado",
    "",
    "5. SOLUCAO APLICADA",
    `Tweaks / otimizações realizadas: ${solution}`,
    `Configurações alteradas (reg, BIOS, driver): ${solution}`,
    "Scripts / ferramentas utilizadas: Não informado",
    `Orientações passadas ao cliente: ${solution}`,
    `Tempo de execução: ${formatTicketDuration(ticket.createdAt, Date.now())}`,
    "",
    "6. RESULTADO E VALIDACAO",
    "Problema resolvido? [ ] Sim  [ ] Parcialmente  [ ] Não",
    `Melhoria de performance observada: ${result}`,
    "Feedback do cliente: Não informado",
    `Pontos pendentes / acompanhamento: ${result}`,
    "Status final do chamado: [x] Encerrado  [ ] Em acompanhamento  [ ] Escalonado",
    "",
    "7. AVALIACAO DE SATISFACAO E OBSERVACOES",
    "Nota do cliente (NPS): [ ] 1  [ ] 2  [ ] 3  [ ] 4  [ ] 5",
    "Notas internas do técnico:",
    `Motivo do fechamento: ${reason}`,
    notes,
    "",
    "Reincidência do problema? [ ] Sim  [ ] Não  [ ] Primeira vez",
    "Sugestões de melhoria: Não informado",
    "Encaminhamento: [x] Nenhum  [ ] Outro técnico  [ ] Financeiro  [ ] Suporte avançado",
    "",
    "Assinatura do Tecnico: _______________________",
    "Confirmação do Cliente: _______________________",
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
    `Última mensagem: ${last?.createdAt?.toISOString?.() || "N/A"}`,
    `Total mensagens: ${list.length}`,
    `Mensagens usuários: ${userMessages.length}`,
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
    : "Não informado";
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

function formatCurrency(value) {
  const amount = Number(value) || 0;
  return amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatReportTime(value) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatTicketDuration(start, end) {
  if (!start) return "Não informado";
  const totalMinutes = Math.max(0, Math.round((end - start) / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours) return `${hours}h ${minutes}min`;
  return `${minutes}min`;
}

function validateTicketPanel(guild, panel, channel) {
  const errors = [];
  if (!channel?.isTextBased?.()) errors.push("canal do painel inválido ou inacessível");
  const permissions = channel?.permissionsFor?.(guild.members.me);
  if (channel && !permissions?.has(PermissionsBitField.Flags.SendMessages)) errors.push(`sem permissão para enviar mensagens em ${channel}`);
  if (channel && !permissions?.has(PermissionsBitField.Flags.EmbedLinks)) errors.push(`sem permissão de Enviar Links/Embeds em ${channel}`);
  if (!panel.useButton && !(panel.useSelectMenu && panel.selectOptions?.length)) errors.push("ative botão ou menu de seleção");
  if (panel.useSelectMenu && !panel.selectOptions?.length) errors.push("adicione pelo menos uma opção ao menu de seleção");

  const staffRoles = panel.staffRoleIds?.length ? panel.staffRoleIds : (panel.staffRoleId ? [panel.staffRoleId] : []);
  const missingRoles = staffRoles.filter(roleId => !guild.roles.cache.has(roleId));
  if (missingRoles.length) errors.push(`cargo staff não encontrado: ${missingRoles.join(", ")}`);
  if (panel.categoryId && !guild.channels.cache.get(panel.categoryId)) errors.push("categoria configurada não existe");
  if (panel.reserveCategoryId && !guild.channels.cache.get(panel.reserveCategoryId)) errors.push("categoria reserva não existe");
  for (const option of panel.selectOptions || []) {
    if (option.categoryId && !guild.channels.cache.get(option.categoryId)) errors.push(`categoria da opção "${option.title}" não existe`);
    const optionMissingRoles = (option.roleIds || []).filter(roleId => !guild.roles.cache.has(roleId));
    if (optionMissingRoles.length) errors.push(`cargo staff da opção "${option.title}" não encontrado: ${optionMissingRoles.join(", ")}`);
  }
  if (panel.bannerImage && !isValidImageUrl(panel.bannerImage)) errors.push("banner tem URL inválida");
  if (panel.thumbnailImage && !isValidImageUrl(panel.thumbnailImage)) errors.push("thumbnail tem URL inválida");
  return errors;
}

function findExistingTicket(config, ownerId, panel, scope = "ticket") {
  const scoped = getScopedTicketConfig(config, scope);
  return Object.entries(scoped.tickets || {}).find(([, data]) => {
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

function buildPrettyTicketChannelName(panel, user, number, option, product = null) {
  if (product) return buildSaleTicketChannelName(user, product, "open");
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

function buildSafeTicketChannelName(panel, user, number, option, product = null) {
  if (product) {
    const userName = user?.globalName || user?.username || "usuario";
    return ["ticket", sanitizeChannelPrefix(userName), sanitizeChannelPrefix(product.name)].filter(Boolean).join("-").slice(0, 100);
  }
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

function buildSaleTicketChannelName(userOrName, product, state = "open") {
  const icon = state === "closed" ? "\uD83D\uDCC1" : "\uD83D\uDCCC";
  const userName = typeof userOrName === "string"
    ? userOrName
    : userOrName?.globalName || userOrName?.username || "usuario";
  return [icon, cleanTicketNamePart(userName), cleanTicketNamePart(product?.name || "produto")]
    .filter(Boolean)
    .join("\u30FB")
    .slice(0, 100);
}

async function renameSaleTicketChannel(channel, ticket, product, state) {
  if (!channel?.setName || !product) return;
  const owner = await channel.client.users.fetch(ticket.ownerId).catch(() => null);
  const userName = owner?.globalName || owner?.username || ticket.ownerId;
  await channel.setName(buildSaleTicketChannelName(userName, product, state)).catch(() => null);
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
  let scope = getTicketScopeFromInteraction(interaction);
  const config = getGuildConfig(interaction.guild.id);
  let ticket = getScopedTicketConfig(config, scope).tickets[interaction.channel.id];
  if (!ticket && scope === "ticket" && config.sales?.tickets?.[interaction.channel.id]) {
    scope = "sales";
    ticket = config.sales.tickets[interaction.channel.id];
  }
  if (!isScopedTicketStaff(interaction.member, config, ticket?.panelId, scope)) return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode deletar.", flags: MessageFlags.Ephemeral });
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
  reopenTicket,
  sendSalePaymentForAmount,
  sendTicketPanel,
  transferTicket
};
