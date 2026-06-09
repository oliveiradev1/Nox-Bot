const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  TextInputStyle,
  UserSelectMenuBuilder
} = require("discord.js");
const {
  applyConfigAutofix,
  buildDevDiagnostic,
  buildDevBan,
  buildDevErrors,
  buildDevHealth,
  buildDevMaintenance,
  buildDevPanel,
  buildDevConfig,
  buildDevPermissions,
  buildDevTickets,
  canRunDevDangerousAction,
  callPanel,
  sanitizedConfigAttachment
} = require("./commands");
const { getDatabaseStatus, getGuildConfig, saveGuildConfig } = require("../database/guildStore");
const {
  buildCustomEmbed,
  communityMenu,
  communitySectionMenu,
  customizeMenu,
  embedMenu,
  feedbackMenu,
  logMenu,
  mainMenu,
  reportsMenu,
  salesAutoMessageMenu,
  salesChannelsMenu,
  salesFeedbackMenu,
  salesLogsMenu,
  salesMenu,
  salesPixMenu,
  salesProductCreateMenu,
  salesProductListMenu,
  salesProductManageMenu,
  salesReportsMenu,
  salesTicketAutomaticMessageMenu,
  salesTicketButtonMenu,
  salesTicketEmbedConfigMenu,
  salesTicketEmbedOverviewMenu,
  salesTicketImageMenu,
  salesTicketManageListMenu,
  salesTicketManageMenu,
  salesTicketMenu,
  salesTicketOpenListMenu,
  salesTicketSelectMenuPanel,
  salesTicketSelectOptionMenu,
  securityMenu,
  securityOptionMenu,
  serverSectionMenu,
  serverMenu,
  ticketButtonMenu,
  ticketAutomaticMessageMenu,
  ticketEmbedConfigMenu,
  ticketEmbedOverviewMenu,
  ticketImageMenu,
  ticketManageListMenu,
  ticketManageMenu,
  ticketOpenListMenu,
  ticketSelectMenuPanel,
  ticketSelectOptionMenu,
  ticketMenu
} = require("../ui/menus");
const { modal } = require("../ui/modals");
const { hasMenuAccess, hasSalesAccess, isTicketStaff } = require("../utils/permissions");
const { normalizeColor, resolveGuildEmojiText, yesNo } = require("../utils/discord");
const { logEmbed, sendLog, userLogEmbed } = require("../utils/logs");
const { updateBotPresence } = require("../utils/presence");
const { recordError } = require("../systems/errorStore");
const {
  connectCall24h,
  disconnectCall24h,
  markCall24hConnected,
  markCall24hDisconnected
} = require("../systems/call24h");
const {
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
} = require("../systems/ticket");
const {
  defaultSalesTicketPanel,
  saveSalesTicketWorkspace
} = require("../systems/sales");
const {
  buildSessionEmbed,
  buildSessionComponents,
  hydrateEmbedSession,
  embedBuilderPanel,
  embedEditorMessage,
  getEmbedSession,
  setUploadSession,
  serializeEmbedSession,
  updateEmbedSession
} = require("../systems/embedEditor");
const { buildProfileCard, buildProfileImageEditor, getProfileImagePresetByValue, resetProfileImages, saveProfileBio, saveProfileBadges, setProfileImageSlot } = require("../systems/profile");
const { getProfileEntry } = require("../database/profileStore");
const {
  defaultMemberCounterConfig,
  normalizeMemberCounterEmojis
} = require("../systems/community/memberCounter");
const { syncCommunityMemberCounter } = require("../systems/community/memberCounterSync");
const { defaultInviteCleanupConfig } = require("../systems/security/inviteCleanup");
const {
  BLOCK_MESSAGE_ACTIONS,
  buildBlockedMessagesListEmbeds,
  defaultBlockedMessagesConfig,
  normalizeAllowedChannels,
  normalizeBlockedMessagesConfig,
  normalizeBlockedWords
} = require("../systems/security/blockedMessages");
const { restoreGuildStructureBackup, writeGuildStructureBackup } = require("../systems/security/ops");

const DEV_USER_IDS = new Set([
  "846883751866400768",
  "330118907438301185",
  "880169129242407014"
]);
const giveawayTimers = new Map();

function saveEmbedMessageSnapshot(guildId, session, overrides = {}) {
  const record = serializeEmbedSession(session, overrides);
  if (!record.messageId) return null;
  const updated = saveGuildConfig(guildId, cfg => {
    cfg.embed = cfg.embed || {};
    cfg.embed.messages = cfg.embed.messages || {};
    cfg.embed.messages[record.messageId] = record;
  });
  return updated.embed?.messages?.[record.messageId] || record;
}

function deleteEmbedMessageSnapshot(guildId, messageId) {
  if (!messageId) return;
  saveGuildConfig(guildId, cfg => {
    if (!cfg.embed?.messages?.[messageId]) return;
    delete cfg.embed.messages[messageId];
  });
}

async function handleInteractionCreate(interaction) {
  if (!interaction.guild) {
    if (interaction.isButton?.() && interaction.customId?.startsWith("dev:")) return handleDevButton(interaction);
    if (interaction.isAnySelectMenu?.() && interaction.customId?.startsWith("dev:")) return handleDevSelect(interaction);
    if (interaction.isModalSubmit?.() && interaction.customId?.startsWith("modal:devConfig:")) return handleDevConfigModal(interaction);
    if (interaction.isModalSubmit?.() && interaction.customId?.startsWith("modal:devBan:")) return handleDevBanModal(interaction);
    if (interaction.isModalSubmit?.() && interaction.customId?.startsWith("modal:devBackupRestore:")) return handleDevBackupRestoreModal(interaction);
    if (interaction.isButton?.() && interaction.customId?.startsWith("feedback:rate:")) return handleFeedbackRating(interaction);
    if (interaction.isModalSubmit?.() && interaction.customId?.startsWith("modal:feedback:")) return handleFeedbackModal(interaction);
    return;
  }

  try {
    if (interaction.isButton() || interaction.isAnySelectMenu()) {
      const publicTicketAction = /^(?:ticket|salesTicket):open(?:Button)?:/.test(interaction.customId) ||
        ["ticket:claim", "ticket:addMember", "ticket:addMemberSelect", "ticket:transfer", "ticket:transferSelect", "ticket:close", "ticket:delete", "ticket:reopen", "salesTicket:claim", "salesTicket:addMember", "salesTicket:addMemberSelect", "salesTicket:transfer", "salesTicket:transferSelect", "salesTicket:close", "salesTicket:delete", "salesTicket:reopen", "salesTicket:setBudget", "community:register:start", "community:giveaway:join"].includes(interaction.customId) ||
        interaction.customId?.startsWith("dev:changelog:open:") ||
        interaction.customId?.startsWith("dev:changelog:channelSelect:") ||
        interaction.customId?.startsWith("community:register:pick:") ||
        interaction.customId?.startsWith("community:suggestion:vote:") ||
        interaction.customId?.startsWith("community:suggestion:info:") ||
        interaction.customId?.startsWith("profile:bio:") ||
        interaction.customId?.startsWith("profile:image:");
      const publicFeedbackAction = interaction.customId?.startsWith("feedback:rate:");
      const salesAction = interaction.customId?.startsWith("sales:");
      if (!publicTicketAction && !publicFeedbackAction && !(salesAction ? hasSalesAccess(interaction.member) : hasMenuAccess(interaction.member))) {
        return interaction.reply({ content: `${interaction.member}, você não tem acesso ao painel. Peça para alguém que tenha permissão liberar você.`, flags: MessageFlags.Ephemeral });
      }
    }

    if (interaction.isButton()) return await handleButton(interaction);
    if (interaction.isAnySelectMenu() && interaction.customId?.startsWith("dev:")) return await handleDevSelect(interaction);
    if (interaction.isAnySelectMenu()) return await handleSelect(interaction);
    if (interaction.isModalSubmit() && interaction.customId?.startsWith("modal:devConfig:")) return await handleDevConfigModal(interaction);
    if (interaction.isModalSubmit() && interaction.customId?.startsWith("modal:devBackupRestore:")) return await handleDevBackupRestoreModal(interaction);
    if (interaction.isModalSubmit()) return await handleModal(interaction);
  } catch (error) {
    if (isIgnorableInteractionError(error)) return null;
    console.error("Erro ao processar interação:", error);
    recordError("interaction", error, {
      guildId: interaction.guild?.id,
      userId: interaction.user?.id,
      customId: interaction.customId || null
    });
    const detail = error?.message ? `\nDetalhe: \`${String(error.message).slice(0, 180)}\`` : "";
    const payload = { content: `Não consegui concluir essa ação. Verifique as permissões e os dados enviados.${detail}`, flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) return interaction.followUp(payload).catch(() => null);
    return interaction.reply(payload).catch(() => null);
  }
}

function isIgnorableInteractionError(error) {
  return error?.code === 10062 || error?.code === 40060;
}

function giveawayKey(guildId, messageId) {
  return `${guildId}:${messageId}`;
}

function buildGiveawayPublicEmbed(config, giveaway, participantsCount = 0) {
  const e = giveaway.embed || {};
  const winners = Math.max(1, Number(giveaway.winners) || 1);
  const lines = [
    e.description || "Participe do sorteio clicando no botão abaixo.",
    "",
    "**Sobre:**",
    `Ganhadores: ${winners}`,
    `Participantes: ${participantsCount}`,
    giveaway.endedAt
      ? `Encerrado: <t:${Math.floor(Number(giveaway.endedAt) / 1000)}:R>`
      : `Termina: <t:${Math.floor(Number(giveaway.endAt || Date.now()) / 1000)}:R>`
  ];
  const embed = new EmbedBuilder()
    .setTitle(e.title || "Sorteio")
    .setColor(normalizeColor(e.color || config.menuColor))
    .setDescription(lines.join("\n"))
    .setFooter({ text: "Patrocinado por Ancer" });
  if (e.image) embed.setImage(e.image);
  if (e.thumbnail) embed.setThumbnail(e.thumbnail);
  return embed;
}

function buildGiveawayRow(disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("community:giveaway:join")
      .setLabel("Participar")
      .setEmoji("??")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled)
  );
}

function pickRandomWinners(userIds, count) {
  const pool = [...userIds];
  const winners = [];
  while (pool.length && winners.length < count) {
    const index = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(index, 1)[0]);
  }
  return winners;
}

async function refreshGiveawayMessage(client, guildId, messageId) {
  const config = getGuildConfig(guildId);
  const giveaway = config.community?.giveaway?.active;
  if (!giveaway || giveaway.messageId !== messageId) return;
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  const channel = guild.channels.cache.get(giveaway.channelId);
  if (!channel?.isTextBased?.()) return;
  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) return;
  const participantsCount = (giveaway.participantIds || []).length;
  const ended = Boolean(giveaway.endedAt);
  await message.edit({
    embeds: [buildGiveawayPublicEmbed(config, giveaway, participantsCount)],
    components: [buildGiveawayRow(ended)]
  }).catch(() => null);
}

function clearGiveawayTimer(guildId, messageId) {
  const key = giveawayKey(guildId, messageId);
  const timer = giveawayTimers.get(key);
  if (timer) clearTimeout(timer);
  giveawayTimers.delete(key);
}

function scheduleGiveawayEnd(client, guildId, messageId, endAt) {
  clearGiveawayTimer(guildId, messageId);
  const delay = Math.max(500, Number(endAt) - Date.now());
  const key = giveawayKey(guildId, messageId);
  const timer = setTimeout(async () => {
    const config = getGuildConfig(guildId);
    const active = config.community?.giveaway?.active;
    if (!active || active.messageId !== messageId || active.endedAt) return;
    const participantIds = active.participantIds || [];
    const winnerCount = Math.max(1, Number(active.winners) || 1);
    const winnerIds = active.fakeWinnerId
      ? [active.fakeWinnerId]
      : pickRandomWinners(participantIds, winnerCount);
    const updated = saveGuildConfig(guildId, cfg => {
      ensureCommunityConfig(cfg);
      const row = cfg.community.giveaway.active;
      if (!row || row.messageId !== messageId || row.endedAt) return;
      row.endedAt = Date.now();
      row.winnerIds = winnerIds;
    });
    await refreshGiveawayMessage(client, guildId, messageId);
    const guild = client.guilds.cache.get(guildId);
    const channel = guild?.channels?.cache?.get(active.channelId);
    if (channel?.isTextBased?.()) {
      const title = active.embed?.title || "Sorteio";
      if (winnerIds.length) {
        await channel.send(`**Parabéns** ${winnerIds.map(id => `<@${id}>`).join(", ")}, você ganhou: ${title}`).catch(() => null);
      } else {
        await channel.send(`Sorteio encerrado: **${title}** sem participantes válidos.`).catch(() => null);
      }
    }
    if (updated?.community?.giveaway?.active?.messageId === messageId) {
      saveGuildConfig(guildId, cfg => {
        ensureCommunityConfig(cfg);
        if (cfg.community.giveaway.active?.messageId === messageId) {
          cfg.community.giveaway.lastResult = cfg.community.giveaway.active;
          cfg.community.giveaway.active = null;
        }
      });
    }
    clearGiveawayTimer(guildId, messageId);
  }, delay);
  giveawayTimers.set(key, timer);
}

async function handleButton(interaction) {
  const config = getGuildConfig(interaction.guild.id);

  if (interaction.customId === "menu:back") return interaction.update(mainMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:personalizar") return interaction.update(customizeMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:servidor") return interaction.update(serverMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:comunidade") return interaction.update(communityMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:seguranca") return interaction.update(securityMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:ticket") return interaction.update(ticketMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:feedback") return interaction.update(feedbackMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:sales") return interaction.update(salesMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:reports") return interaction.update(reportsMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:embed") return interaction.update(embedMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "menu:log") return interaction.update(logMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId.startsWith("profile:bio:")) {
    const [, , guildId, targetId, sourceChannelId, sourceMessageId] = interaction.customId.split(":");
    const currentConfig = getGuildConfig(guildId || interaction.guild.id);
    const currentBio = String(currentConfig.community?.profiles?.[targetId]?.bio || "");
    return interaction.showModal(modal(`modal:profile:bio:${guildId}:${targetId}:${sourceChannelId || interaction.channelId}:${sourceMessageId || interaction.message.id}`, "Atualizar bio", [
      { id: "bio", label: "Sua bio", style: TextInputStyle.Paragraph, required: true, value: currentBio.slice(0, 300), maxLength: 300 }
    ]));
  }
  if (interaction.customId.startsWith("profile:image:upload:")) {
    const [, , , slot, guildId, targetId] = interaction.customId.split(":");
    if (interaction.user.id !== targetId) {
      return interaction.reply({ content: "Apenas quem abriu o editor pode enviar essa imagem.", flags: MessageFlags.Ephemeral });
    }
    setUploadSession(guildId, targetId, `profile:image:${slot}`, {
      panelChannelId: interaction.channelId,
      panelMessageId: interaction.message?.id || null
    });
    return interaction.reply({
      content: slot === "bg"
        ? "Envie agora a imagem do **fundo** como anexo ou link direto."
        : "Envie agora a imagem do **card direito** como anexo ou link direto.",
      flags: MessageFlags.Ephemeral
    });
  }
  if (interaction.customId.startsWith("profile:image:clear:")) {
    const [, , , slot, guildId, targetId] = interaction.customId.split(":");
    if (interaction.user.id !== targetId) {
      return interaction.reply({ content: "Apenas quem abriu o editor pode alterar este perfil.", flags: MessageFlags.Ephemeral });
    }
    await setProfileImageSlot(guildId, targetId, slot, null);
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    const payload = await buildProfileImageEditor(interaction.guild, member, config, interaction.user.id).catch(() => null);
    if (!payload) return interaction.reply({ content: "Não consegui atualizar o editor agora.", flags: MessageFlags.Ephemeral });
    return interaction.update(payload);
  }
  if (interaction.customId.startsWith("profile:image:reset:")) {
    const [, , , guildId, targetId] = interaction.customId.split(":");
    if (interaction.user.id !== targetId) {
      return interaction.reply({ content: "Apenas quem abriu o editor pode alterar este perfil.", flags: MessageFlags.Ephemeral });
    }
    await resetProfileImages(guildId, targetId);
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    const payload = await buildProfileImageEditor(interaction.guild, member, config, interaction.user.id).catch(() => null);
    if (!payload) return interaction.reply({ content: "Não consegui atualizar o editor agora.", flags: MessageFlags.Ephemeral });
    return interaction.update(payload);
  }
  if (interaction.customId.startsWith("profile:image:back:")) {
    const [, , , guildId, targetId] = interaction.customId.split(":");
    if (interaction.user.id !== targetId) {
      return interaction.reply({ content: "Apenas quem abriu o editor pode visualizar este perfil.", flags: MessageFlags.Ephemeral });
    }
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    const payload = await buildProfileCard(interaction.guild, member, config, interaction.user.id);
    if (!payload) return interaction.reply({ content: "Não consegui abrir o perfil agora.", flags: MessageFlags.Ephemeral });
    return interaction.update(payload);
  }
  if (interaction.customId === "community:profileBadges:toggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.profileBadges = cfg.community.profileBadges || { enabled: false, definitions: [] };
      cfg.community.profileBadges.enabled = !cfg.community.profileBadges.enabled;
      cfg.community.profileBadges.panelChannelId = interaction.channelId;
      cfg.community.profileBadges.panelMessageId = interaction.message?.id || null;
    });
    return interaction.update(communitySectionMenu(updated, "profile_badges", interaction.user, interaction.client.user));
  }
  if (interaction.customId === "community:profileBadges:create") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.profileBadges.panelChannelId = interaction.channelId;
      cfg.community.profileBadges.panelMessageId = interaction.message?.id || null;
    });
    return interaction.showModal(modal(`modal:community:profileBadges:create:${interaction.guild.id}`, "Criar Badge Perfil", [
      { id: "name", label: "Nome da badge", required: true, maxLength: 32 },
      { id: "emoji", label: "Emoji do servidor ou emoji normal", required: true, maxLength: 100, placeholder: "Ex.: <:vip:123456789012345678> ou ⭐" }
    ]));
  }
  if (interaction.customId === "community:profileBadges:assign") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.profileBadges.panelChannelId = interaction.channelId;
      cfg.community.profileBadges.panelMessageId = interaction.message?.id || null;
    });
    return interaction.showModal(modal(`modal:community:profileBadges:assign:${interaction.guild.id}`, "Atribuir Badge Perfil", [
      { id: "user", label: "Usuário ou menção", required: true, placeholder: "Ex.: @membro ou 123456789012345678" },
      { id: "badge", label: "ID da badge", required: true, placeholder: "Ex.: vip" }
    ]));
  }
  if (interaction.customId === "community:profileBadges:remove") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.profileBadges.panelChannelId = interaction.channelId;
      cfg.community.profileBadges.panelMessageId = interaction.message?.id || null;
    });
    return interaction.showModal(modal(`modal:community:profileBadges:remove:${interaction.guild.id}`, "Remover Badge Perfil", [
      { id: "user", label: "Usuário ou menção", required: true, placeholder: "Ex.: @membro ou 123456789012345678" },
      { id: "badge", label: "ID da badge", required: true, placeholder: "Ex.: vip" }
    ]));
  }
  if (interaction.customId === "community:giveaway:join") {
    const giveaway = config.community?.giveaway?.active;
    if (!giveaway || giveaway.messageId !== interaction.message?.id) {
      return interaction.reply({ content: "Este sorteio não está mais ativo.", flags: MessageFlags.Ephemeral });
    }
    if (giveaway.endedAt || Date.now() >= Number(giveaway.endAt || 0)) {
      return interaction.reply({ content: "Este sorteio já foi encerrado.", flags: MessageFlags.Ephemeral });
    }
    if (giveaway.requiresVoice) {
      const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
      if (!member?.voice?.channelId) {
        return interaction.reply({ content: "Você precisa estar em call para participar deste sorteio.", flags: MessageFlags.Ephemeral });
      }
    }
    const alreadyIn = (giveaway.participantIds || []).includes(interaction.user.id);
    if (!alreadyIn) {
      saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        const active = cfg.community.giveaway.active;
        if (!active || active.messageId !== interaction.message?.id || active.endedAt) return;
        active.participantIds = active.participantIds || [];
        if (!active.participantIds.includes(interaction.user.id)) active.participantIds.push(interaction.user.id);
      });
      await refreshGiveawayMessage(interaction.client, interaction.guild.id, interaction.message.id);
    }
    if (alreadyIn) {
      return interaction.reply({ content: `${interaction.user}, você já está participando deste sorteio.`, flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({ content: `${interaction.user}, você entrou com sucesso no sorteio!`, flags: MessageFlags.Ephemeral });
  }
  if (interaction.customId.startsWith("community:suggestion:vote:")) {
    const [, , , type, messageId] = interaction.customId.split(":");
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.suggestion.votes = cfg.community.suggestion.votes || {};
      const row = cfg.community.suggestion.votes[messageId];
      if (!row) return;
      row.positiveUserIds = row.positiveUserIds || [];
      row.negativeUserIds = row.negativeUserIds || [];
      row.positiveUserIds = row.positiveUserIds.filter(id => id !== interaction.user.id);
      row.negativeUserIds = row.negativeUserIds.filter(id => id !== interaction.user.id);
      if (type === "up") row.positiveUserIds.push(interaction.user.id);
      else row.negativeUserIds.push(interaction.user.id);
      row.updatedAt = Date.now();
    });
    const voteRow = updated.community?.suggestion?.votes?.[messageId];
    if (!voteRow) return interaction.reply({ content: "Sugestão não encontrada.", flags: MessageFlags.Ephemeral });
    const total = (voteRow.positiveUserIds?.length || 0) + (voteRow.negativeUserIds?.length || 0);
    const upPct = total ? ((voteRow.positiveUserIds.length / total) * 100).toFixed(1) : "0.0";
    const downPct = total ? ((voteRow.negativeUserIds.length / total) * 100).toFixed(1) : "0.0";
    const buttons = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`community:suggestion:vote:up:${messageId}`).setEmoji("\uD83D\uDC4D").setLabel(`(${upPct}%)`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`community:suggestion:vote:down:${messageId}`).setEmoji("\uD83D\uDC4E").setLabel(`(${downPct}%)`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`community:suggestion:info:${messageId}`).setLabel("Info").setStyle(ButtonStyle.Secondary)
    );
    return interaction.update({ components: [buttons] });
  }
  if (interaction.customId.startsWith("community:suggestion:info:")) {
    const messageId = interaction.customId.split(":")[3];
    const row = config.community?.suggestion?.votes?.[messageId];
    if (!row) return interaction.reply({ content: "Sugestão não encontrada.", flags: MessageFlags.Ephemeral });
    const up = row.positiveUserIds?.length ? row.positiveUserIds.map(id => `<@${id}>`).join(", ") : "Ninguém votou";
    const down = row.negativeUserIds?.length ? row.negativeUserIds.map(id => `<@${id}>`).join(", ") : "Ninguém votou";
    const total = (row.positiveUserIds?.length || 0) + (row.negativeUserIds?.length || 0);
    const embed = new EmbedBuilder()
      .setColor(normalizeColor(config.menuColor))
      .setTitle("Informações - Ancer")
      .setDescription([
        "**Usuários que votaram Positivo:**",
        up,
        "",
        "**Usuários que votaram Negativo:**",
        down,
        "",
        "**Total de Votos**",
        `\`${total}\``
      ].join("\n"));
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }
  if (interaction.customId === "community:back") return interaction.update(communityMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId.startsWith("dev:changelog:open:")) {
    if (!isDevUserId(interaction.user.id, interaction.guild)) {
      return interaction.reply({ content: "Apenas dev autorizado pode usar este comando.", flags: MessageFlags.Ephemeral });
    }
    const ownerId = interaction.customId.split(":")[3];
    if (interaction.user.id !== ownerId) {
      return interaction.reply({ content: "Somente quem chamou o comando pode abrir este changelog.", flags: MessageFlags.Ephemeral });
    }
    return interaction.showModal(modal(`modal:devChangelog:${ownerId}`, "Publicar Changelog", [
      { id: "title", label: "Título", required: true, maxLength: 100, placeholder: "Ex: Atualização v2.4.0" },
      { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, required: true, maxLength: 4000, placeholder: "Descreva as mudanças..." },
      { id: "color", label: "Cor HEX (opcional)", required: false, value: config.menuColor || "#2B6CFF", maxLength: 20, placeholder: "#2B6CFF" }
    ]));
  }
  if (interaction.customId.startsWith("community:")) {
    if (interaction.customId.startsWith("community:soon:")) {
      return interaction.reply({ content: "Em Breve", flags: MessageFlags.Ephemeral });
    }

    if (interaction.customId === "community:memberCounter:back") {
      return interaction.update(communitySectionMenu(config, "home", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:memberCounter:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.memberCounter.enabled = !cfg.community.memberCounter.enabled;
      });
      await syncCommunityMemberCounter(interaction.guild);
      return interaction.update(communitySectionMenu(updated, "memberCounter", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:memberCounter:channel") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:memberCounter:channelSelect")
          .setPlaceholder("Selecione o canal do contador")
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o canal que o bot vai atualizar no tópico.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:memberCounter:message") {
      const counter = config.community?.memberCounter || {};
      return interaction.showModal(modal("modal:community:memberCounter:message", "Configurar mensagem do contador", [
        { id: "message", label: "Mensagem do assunto do canal", required: true, style: TextInputStyle.Paragraph, value: counter.message || "**Membros:**", maxLength: 400 }
      ]));
    }
    if (interaction.customId === "community:memberCounter:emojis") {
      setUploadSession(interaction.guild.id, interaction.user.id, "community:memberCounter:emojis", {
        panelChannelId: interaction.channelId,
        panelMessageId: interaction.message?.id || null,
        panelSection: "memberCounter"
      });
      return interaction.reply({
        content: "Envie no chat a numeração e o emoji com espaço, exemplo: `0 😀`\nPara cancelar a operação digite: `cancelar`",
        flags: MessageFlags.Ephemeral
      });
    }
    if (interaction.customId === "community:memberCounter:sync") {
      await interaction.deferUpdate().catch(() => null);
      await syncCommunityMemberCounter(interaction.guild);
      await interaction.followUp({ content: "Tópico do contador atualizado agora.", flags: MessageFlags.Ephemeral }).catch(() => null);
      return;
    }
    if (interaction.customId === "community:memberCounter:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.memberCounter = defaultMemberCounterConfig();
      });
      await syncCommunityMemberCounter(interaction.guild);
      return interaction.update(communitySectionMenu(updated, "memberCounter", interaction.user, interaction.client.user));
    }

    if (interaction.customId === "community:whitelist:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.whitelist.enabled = !cfg.community.whitelist.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "whitelist"));
    }
    if (interaction.customId === "community:whitelist:mode") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.whitelist.mode = cfg.community.whitelist.mode === "custom" ? "default" : "custom";
      });
      return interaction.update(communitySectionMenu(updated, "whitelist"));
    }
    if (interaction.customId === "community:whitelist:channels") {
      const w = config.community?.whitelist || {};
      return interaction.showModal(modal("modal:community:whitelist:channels", "Configurar canais da whitelist", [
        { id: "channelId", label: "Canal da whitelist", required: true, value: w.channelId || "", placeholder: "Informe o ID do canal da whitelist" },
        { id: "ticketsChannelId", label: "Canal das fichas", required: true, value: w.ticketsChannelId || "", placeholder: "Informe o ID do canal de fichas" },
        { id: "logChannelId", label: "Canal de logs", required: true, value: w.logChannelId || "", placeholder: "Informe o ID do canal de logs" }
      ]));
    }
    if (interaction.customId === "community:whitelist:questions") {
      return interaction.update(communitySectionMenu(config, "whitelist_questions"));
    }
    if (interaction.customId === "community:whitelist:back") {
      return interaction.update(communitySectionMenu(config, "whitelist"));
    }
    if (interaction.customId === "community:whitelist:questionAdd") {
      return interaction.showModal(modal("modal:community:whitelist:question:add", "Adicionar pergunta", [
        { id: "question", label: "Pergunta (máx. 100 caracteres)", required: true, maxLength: 100 }
      ]));
    }
    if (interaction.customId === "community:whitelist:questionRemove") {
      return interaction.showModal(modal("modal:community:whitelist:question:remove", "Remover pergunta", [
        { id: "index", label: "Número da pergunta", required: true, placeholder: "Ex.: 1" }
      ]));
    }
    if (interaction.customId === "community:whitelist:approvedRole") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:whitelist:approvedRoleSelect")
          .setPlaceholder("Selecione o cargo aprovado")
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o cargo aprovado.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:whitelist:addRole") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:whitelist:addRoleSelect")
          .setPlaceholder("Selecione os cargos responsáveis para adicionar.")
          .setMinValues(1)
          .setMaxValues(10)
      );
      return interaction.reply({ content: "Selecione os cargos responsáveis para adicionar.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:whitelist:removeRole") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:whitelist:removeRoleSelect")
          .setPlaceholder("Selecione os cargos responsáveis para remover.")
          .setMinValues(1)
          .setMaxValues(10)
      );
      return interaction.reply({ content: "Selecione os cargos responsáveis para remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:whitelist:embed") {
      return interaction.update(communitySectionMenu(config, "whitelist_embed"));
    }
    if (interaction.customId === "community:whitelist:embed:color") {
      const color = config.community?.whitelist?.embed?.color || config.menuColor || "#2B6CFF";
      return interaction.showModal(modal("modal:community:whitelist:embed:color", "Cor da embed da whitelist", [
        { id: "color", label: "Cor HEX", required: true, value: color, maxLength: 20 }
      ]));
    }
    if (interaction.customId === "community:whitelist:embed:save") {
      return interaction.reply({ content: "Configurações da embed salvas.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:whitelist:embed:send") {
      const w = config.community?.whitelist || {};
      const channel = interaction.guild.channels.cache.get(w.channelId || interaction.channelId);
      if (!channel?.isTextBased?.()) return interaction.reply({ content: "Canal da whitelist inválido. Configure os canais primeiro.", flags: MessageFlags.Ephemeral });
      const payload = communitySectionMenu(config, "whitelist_embed");
      await channel.send({ embeds: payload.embeds }).catch(() => null);
      return interaction.reply({ content: `Embed enviada em ${channel}.`, flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:whitelist:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.whitelist = {
          enabled: true,
          mode: "default",
          channelId: null,
          ticketsChannelId: null,
          logChannelId: null,
          approvedRoleId: null,
          staffRoleIds: [],
          questions: [],
          embed: {
            color: cfg.menuColor || "#2B6CFF",
            items: [{ id: "item_default", type: "text", title: "Verificação", description: "Clique no botão para iniciar a verificação." }]
          }
        };
      });
      return interaction.update(communitySectionMenu(updated, "whitelist"));
    }

    if (interaction.customId === "community:register:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.register.enabled = !cfg.community.register.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "register", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:manual" || interaction.customId === "community:register:auto") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.register.mode = interaction.customId.endsWith(":auto") ? "auto" : "manual";
      });
      return interaction.update(communitySectionMenu(updated, updated.community.register.mode === "auto" ? "register_auto" : "register_manual", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:back") {
      return interaction.update(communitySectionMenu(config, "register", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:setup") {
      return interaction.update(communitySectionMenu(config, "register_pages", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:auto:embed") {
      return interaction.update(communitySectionMenu(config, "register_embed", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:auto:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.register.channelId = null;
        cfg.community.register.auto = {
          pages: defaultRegisterPages(),
          embed: defaultRegisterEmbed(cfg.menuColor)
        };
      });
      return interaction.update(communitySectionMenu(updated, "register_auto", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:logChannel") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:register:logChannelSelect")
          .setPlaceholder("Selecione canais...")
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione canais que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:register:auto:channel") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:register:channelSelect")
          .setPlaceholder("Selecione canais...")
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione canais que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:register:addRole") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:register:addRoleSelect")
          .setPlaceholder("Selecione cargos...")
          .setMinValues(1)
          .setMaxValues(10)
      );
      return interaction.reply({ content: "Selecione cargos que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:register:removeRole") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:register:removeRoleSelect")
          .setPlaceholder("Selecione cargos...")
          .setMinValues(1)
          .setMaxValues(10)
      );
      return interaction.reply({ content: "Selecione cargos que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:register:leader") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:register:leaderSelect")
          .setPlaceholder("Selecione um cargo")
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o cargo líder.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId.startsWith("community:register:page:")) {
      const pageKey = interaction.customId.split(":")[3];
      const reg = config.community?.register || {};
      const pages = reg.mode === "auto" ? (reg.auto?.pages || defaultRegisterPages()) : (reg.manual?.pages || defaultRegisterPages());
      const selected = (pages[pageKey] || []).slice(0, 4);
      return interaction.showModal(modal(`modal:community:register:page:${pageKey}`, registerPageLabel(pageKey), [
        { id: "role1", label: "Cargo 1", required: false, value: selected[0] ? `<@&${selected[0]}>` : "", placeholder: "Mencao ou ID do cargo" },
        { id: "role2", label: "Cargo 2", required: false, value: selected[1] ? `<@&${selected[1]}>` : "", placeholder: "Mencao ou ID do cargo" },
        { id: "role3", label: "Cargo 3", required: false, value: selected[2] ? `<@&${selected[2]}>` : "", placeholder: "Mencao ou ID do cargo" },
        { id: "role4", label: "Cargo 4", required: false, value: selected[3] ? `<@&${selected[3]}>` : "", placeholder: "Mencao ou ID do cargo" }
      ]));
    }
    if (interaction.customId === "community:register:pages:finish") {
      const view = config.community?.register?.mode === "auto" ? "register_auto" : "register_manual";
      return interaction.update(communitySectionMenu(config, view, interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:embed:color") {
      const color = config.community?.register?.auto?.embed?.color || config.menuColor || "#2B6CFF";
      return interaction.showModal(modal("modal:community:register:embed:color", "Cor da embed do registro", [
        { id: "color", label: "Cor HEX", required: true, value: color, maxLength: 20 }
      ]));
    }
    if (interaction.customId === "community:register:embed:save") {
      return interaction.reply({ content: "Configurações da embed salvas.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:register:embed:send") {
      const chId = config.community?.register?.channelId;
      const channel = interaction.guild.channels.cache.get(chId || interaction.channelId);
      if (!channel?.isTextBased?.()) return interaction.reply({ content: "Canal de registro inválido.", flags: MessageFlags.Ephemeral });
      const button = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("community:register:start").setLabel("Register").setStyle(ButtonStyle.Secondary)
      );
      await channel.send({ embeds: communitySectionMenu(config, "register_embed", interaction.user, interaction.client.user).embeds, components: [button] }).catch(() => null);
      return interaction.reply({ content: `Painel enviado em ${channel}.`, flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:register:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.register = {
          enabled: true,
          mode: "manual",
          channelId: null,
          logChannelId: null,
          registrarRoleIds: [],
          leaderRoleId: null,
          manual: { command: "xregistrar | xreg", pages: defaultRegisterPages() },
          auto: { pages: defaultRegisterPages(), embed: defaultRegisterEmbed(cfg.menuColor) }
        };
      });
      return interaction.update(communitySectionMenu(updated, "register", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:register:resetRecords") {
      return interaction.reply({ content: "Em Breve", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:register:start") {
      const reg = config.community?.register || {};
      if (!reg.enabled) return interaction.reply({ content: "O sistema de registro está desativado.", flags: MessageFlags.Ephemeral });
      const pages = reg.mode === "auto" ? (reg.auto?.pages || defaultRegisterPages()) : (reg.manual?.pages || defaultRegisterPages());
      const view = registerProgressView(interaction, pages, 0, []);
      return interaction.reply({ ...view, flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId.startsWith("community:register:pick:")) {
      const [, , , pageKey, roleId] = interaction.customId.split(":");
      const reg = config.community?.register || {};
      const pages = reg.mode === "auto" ? (reg.auto?.pages || defaultRegisterPages()) : (reg.manual?.pages || defaultRegisterPages());
      const order = registerPageFlow(pages);
      const pageIndex = Number.parseInt(interaction.message?.embeds?.[0]?.footer?.text?.match(/Página - \[(\d+)\/(\d+)\]/)?.[1] || "1", 10) - 1;
      const selected = new Set(parseMentionRoleIds(interaction.message?.embeds?.[0]?.description || ""));
      if (roleId && roleId !== "none") selected.add(roleId);
      const nextIndex = Math.min(pageIndex + 1, order.length - 1);
      if (pageIndex >= order.length - 1) {
        const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        const addedRoles = Array.from(selected);
        if (member) {
          const manageable = addedRoles.filter(id => interaction.guild.roles.cache.has(id));
          if (manageable.length) await member.roles.add(manageable).catch(() => null);
        }
        const logChannelId = reg.logChannelId;
        const logChannel = logChannelId ? interaction.guild.channels.cache.get(logChannelId) : null;
        if (logChannel?.isTextBased?.()) {
          await logChannel.send({
            embeds: [userLogEmbed("Cargo adicionado", member || interaction.user, [
              `Modo: \`${reg.mode === "auto" ? "Automático" : "Manual"}\``,
              `Cargo(s): ${addedRoles.length ? addedRoles.map(id => `<@&${id}>`).join(", ") : "`Nenhum`"}`,
              `Adicionado por: ${interaction.client.user ? `${interaction.client.user} (\`${interaction.client.user.id}\`)` : "`Bot`"}`
            ], config.menuColor)]
          }).catch(() => null);
        }
        return interaction.update({
          embeds: [new EmbedBuilder().setColor(normalizeColor(config.menuColor)).setTitle("Sistema de Registro - Ancer").setDescription(`Cargos Adicionados(s)\n${Array.from(selected).map(id => `<@&${id}>`).join("\n") || "`Nenhum`"}`)],
          components: []
        });
      }
      return interaction.update(registerProgressView(interaction, pages, nextIndex, Array.from(selected)));
    }

    if (interaction.customId === "community:staff:back") {
      return interaction.update(communitySectionMenu(config, "staffScore"));
    }
    if (interaction.customId === "community:staff:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.staffScore.enabled = !cfg.community.staffScore.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "staffScore"));
    }
    if (interaction.customId === "community:staff:createArea") {
      return interaction.showModal(modal("modal:community:staff:createArea", "Criar Nova Área", [
        { id: "name", label: "Nome da nova Área", required: true, maxLength: 50, placeholder: "Suporte, Vendas, Moderação..." }
      ]));
    }
    if (interaction.customId === "community:staff:configArea") {
      return interaction.update(communitySectionMenu(config, "staffScore_areaType"));
    }
    if (interaction.customId === "community:staff:allowedRoles") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder().setCustomId("community:staff:allowedRolesSelect").setPlaceholder("Selecione algum cargo...").setMinValues(1).setMaxValues(5)
      );
      return interaction.reply({ content: "Selecione até 5 cargos que seráo permitidos para pontuação.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:staff:logChannel") {
      return interaction.showModal(modal("modal:community:staff:logChannel", "Canal de Logs", [
        { id: "channel", label: "ID ou menção do canal", required: true, placeholder: "#canal ou 123..." }
      ]));
    }
    if (interaction.customId === "community:staff:listAreas") {
      const areas = config.community?.staffScore?.customAreas || [];
      const content = areas.length ? areas.map((a, i) => `${i + 1}. ${a.name} (${a.enabled ? "Ativado" : "Desativado"})`).join("\n")
        : "Nenhuma Área customizada encontrada!\n\nVocê pode criar Áreas usando o botão \"Criar Nova Área\".";
      return interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:staff:sendRank") {
      return interaction.update(communitySectionMenu(config, "staffScore_embed"));
    }
    if (interaction.customId === "community:staff:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.staffScore = defaultStaffScoreConfig(cfg.menuColor);
      });
      return interaction.update(communitySectionMenu(updated, "staffScore"));
    }
    if (interaction.customId === "community:staff:areas:default") {
      return interaction.showModal(modal("modal:community:staff:toggleDefault", "Áreas Padrão", [
        { id: "value", label: "Ativar/desativar: migracao,recrutamento,registro,movcall", required: true, placeholder: "migracao,registro" }
      ]));
    }
    if (interaction.customId === "community:staff:areas:custom") {
      return interaction.reply({ content: "Use \"Criar Nova Área\" para adicionar Áreas personalizadas.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId.startsWith("community:staff:embed:")) {
      const field = interaction.customId.split(":")[3];
      if (field === "send") {
        const data = config.community?.staffScore?.rankEmbed || {};
        const embed = new EmbedBuilder().setTitle(data.title || "Título").setColor(normalizeColor(data.color || config.menuColor)).setDescription(data.description || "");
        if (data.image) embed.setImage(data.image);
        if (data.thumbnail) embed.setThumbnail(data.thumbnail);
        await interaction.channel.send({ embeds: [embed] }).catch(() => null);
        return interaction.reply({ content: "Embed enviada.", flags: MessageFlags.Ephemeral });
      }
      return interaction.showModal(modal(`modal:community:staff:embed:${field}`, "Configurar Embed", [
        { id: "value", label: field === "title" ? "Título" : field === "description" ? "Descrição" : "URL da imagem", required: true, style: field === "description" ? TextInputStyle.Paragraph : TextInputStyle.Short }
      ]));
    }

    if (interaction.customId === "community:suggestion:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.suggestion.enabled = !cfg.community.suggestion.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "suggestion"));
    }
    if (interaction.customId === "community:suggestion:channel") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:suggestion:channelSelect")
          .setPlaceholder("Selecione canais...")
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione canais que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:suggestion:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.suggestion = { enabled: false, channelId: null, votes: {} };
      });
      return interaction.update(communitySectionMenu(updated, "suggestion"));
    }

    if (interaction.customId === "community:giveaway:back") {
      return interaction.update(communitySectionMenu(config, "giveaway"));
    }
    if (interaction.customId === "community:giveaway:fake") {
      setUploadSession(interaction.guild.id, interaction.user.id, "community:giveaway:fake", { panelChannelId: interaction.channelId, panelMessageId: interaction.message?.id || null, panelSection: "giveaway" });
      return interaction.reply({ content: "Envie no chat o (@usuario/id) do ganhador desejado\nPara desativar o sorteio fake digite: `desativar`", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:giveaway:duration") {
      setUploadSession(interaction.guild.id, interaction.user.id, "community:giveaway:duration", { panelChannelId: interaction.channelId, panelMessageId: interaction.message?.id || null, panelSection: "giveaway" });
      return interaction.reply({ content: "Envie no chat o tempo desejado para o sorteio!\nExemplo: `10s` ou `10m` ou `10h` ou `10d`\nOu digite `cancelar` para cancelar a operação.", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:giveaway:winners") {
      setUploadSession(interaction.guild.id, interaction.user.id, "community:giveaway:winners", { panelChannelId: interaction.channelId, panelMessageId: interaction.message?.id || null, panelSection: "giveaway" });
      return interaction.reply({ content: "Defina o número de ganhadores que deseja sortear.\nPara cancelar a operação digite: `cancelar`", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:giveaway:channel") {
      setUploadSession(interaction.guild.id, interaction.user.id, "community:giveaway:channel", { panelChannelId: interaction.channelId, panelMessageId: interaction.message?.id || null, panelSection: "giveaway" });
      return interaction.reply({ content: "Envie no chat o (#canal/id) do canal desejado\nPara cancelar a operação digite: `cancelar`", flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:giveaway:requirements") {
      return interaction.update(communitySectionMenu(config, "giveaway_requirements"));
    }
    if (interaction.customId === "community:giveaway:req:call") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.giveaway.requiresVoice = !cfg.community.giveaway.requiresVoice;
      });
      return interaction.update(communitySectionMenu(updated, "giveaway_requirements"));
    }
    if (interaction.customId === "community:giveaway:req:messages") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.giveaway.requiresMessages = !cfg.community.giveaway.requiresMessages;
      });
      return interaction.update(communitySectionMenu(updated, "giveaway_requirements"));
    }
    if (interaction.customId === "community:giveaway:embed") {
      const g = config.community?.giveaway || {};
      if (!g.channelId || !(Number(g.durationSeconds) > 0) || !(Number(g.winners) > 0)) {
        return interaction.reply({ content: "Para liberar o Configurar Embed, defina primeiro: canal, duração e número de ganhadores.", flags: MessageFlags.Ephemeral });
      }
      return interaction.update(communitySectionMenu(config, "giveaway_embed"));
    }
    if (interaction.customId.startsWith("community:giveaway:embed:")) {
      const field = interaction.customId.split(":")[3];
      if (field === "send") {
        const g = config.community?.giveaway || {};
        const e = g.embed || {};
        const channel = interaction.guild.channels.cache.get(g.channelId || interaction.channelId);
        if (!channel?.isTextBased?.()) return interaction.reply({ content: "Canal de sorteio inválido.", flags: MessageFlags.Ephemeral });

        const endAt = Date.now() + Math.max(1, Number(g.durationSeconds) || 1) * 1000;
        const giveawayData = {
          winners: Math.max(1, Number(g.winners) || 1),
          fakeWinnerId: g.fakeWinnerId || null,
          requiresVoice: Boolean(g.requiresVoice),
          requiresMessages: Boolean(g.requiresMessages),
          channelId: channel.id,
          endAt,
          endedAt: null,
          participantIds: [],
          winnerIds: [],
          embed: {
            title: e.title || "Sorteio",
            description: e.description || "Participe do sorteio clicando no botão abaixo.",
            image: e.image || null,
            thumbnail: e.thumbnail || null,
            color: e.color || config.menuColor
          }
        };

        const sent = await channel.send({
          embeds: [buildGiveawayPublicEmbed(config, giveawayData, 0)],
          components: [buildGiveawayRow(false)]
        }).catch(() => null);
        if (!sent) return interaction.reply({ content: "Não consegui enviar o sorteio no canal.", flags: MessageFlags.Ephemeral });

        saveGuildConfig(interaction.guild.id, cfg => {
          ensureCommunityConfig(cfg);
          cfg.community.giveaway.active = { ...giveawayData, messageId: sent.id };
        });

        scheduleGiveawayEnd(interaction.client, interaction.guild.id, sent.id, endAt);
        return interaction.reply({ content: `Sorteio enviado em ${channel}.`, flags: MessageFlags.Ephemeral });
      }
      if (field === "color") {
        const currentColor = config.community?.giveaway?.embed?.color || config.menuColor || "#2B6CFF";
        return interaction.showModal(modal("modal:community:giveaway:embed:color", "Cor da Embed do Sorteio", [
          { id: "value", label: "Cor HEX (#2B6CFF)", required: true, value: currentColor }
        ]));
      }
      return interaction.showModal(modal(`modal:community:giveaway:embed:${field}`, "Configurar Embed", [
        { id: "value", label: field === "title" ? "Título" : field === "description" ? "Descrição" : "URL da imagem", required: true, style: field === "description" ? TextInputStyle.Paragraph : TextInputStyle.Short }
      ]));
    }

    if (interaction.customId === "community:giveaway:reset") {
      const active = config.community?.giveaway?.active;
      if (active?.messageId) clearGiveawayTimer(interaction.guild.id, active.messageId);
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.giveaway = {
          enabled: false,
          durationSeconds: 0,
          winners: 0,
          channelId: null,
          fakeWinnerId: null,
          requiresVoice: false,
          requiresMessages: false,
          active: null,
          lastResult: null,
          embed: {
            title: "Título",
            description: "Todos os campos vazios não irão aparecer ao enviar a mensagem.",
            image: null,
            thumbnail: null,
            color: cfg.menuColor || "#2B6CFF"
          }
        };
      });
      return interaction.update(communitySectionMenu(updated, "giveaway"));
    }

    if (interaction.customId === "community:ranks:back") {
      return interaction.update(communitySectionMenu(config, "ranks", interaction.user, interaction.client.user));
    }
    if (interaction.customId === "community:ranks:chat:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.chat.enabled = !cfg.community.ranks.chat.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "ranks_chat"));
    }
    if (interaction.customId === "community:ranks:call:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.call.enabled = !cfg.community.ranks.call.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "ranks_call"));
    }
    if (interaction.customId === "community:ranks:settings:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.settings.enabled = !cfg.community.ranks.settings.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "ranks_settings"));
    }
    if (interaction.customId === "community:ranks:levelup:toggle") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.levelUp.enabled = !cfg.community.ranks.levelUp.enabled;
      });
      return interaction.update(communitySectionMenu(updated, "ranks_levelup"));
    }
    if (interaction.customId === "community:ranks:chat:reset" || interaction.customId === "community:ranks:chat:resetAll") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.chat.users = {};
      });
      return interaction.update(communitySectionMenu(updated, "ranks_chat"));
    }
    if (interaction.customId === "community:ranks:call:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.call.users = {};
      });
      return interaction.update(communitySectionMenu(updated, "ranks_call"));
    }
    if (interaction.customId === "community:ranks:settings:resetGlobal") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.call.users = {};
        cfg.community.ranks.settings.lastGlobalResetAt = Date.now();
      });
      return interaction.update(communitySectionMenu(updated, "ranks_settings"));
    }
    if (interaction.customId === "community:ranks:settings:muted") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.settings.mutedTimeCounts = !cfg.community.ranks.settings.mutedTimeCounts;
      });
      return interaction.update(communitySectionMenu(updated, "ranks_settings"));
    }
    if (interaction.customId === "community:ranks:settings:roles") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:ranks:settings:rolesSelect")
          .setPlaceholder("Selecione cargos...")
          .setMinValues(1)
          .setMaxValues(10)
      );
      return interaction.reply({ content: "Selecione cargos que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:settings:categories") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:ranks:settings:categoriesSelect")
          .setPlaceholder("Selecione canais...")
          .setChannelTypes(ChannelType.GuildCategory, ChannelType.GuildVoice, ChannelType.GuildStageVoice)
          .setMinValues(1)
          .setMaxValues(25)
      );
      return interaction.reply({ content: "Selecione canais que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:settings:hours") {
      return interaction.showModal(modal("modal:community:ranks:settings:hours", "Horário de Tempo em Dobro", [
        { id: "value", label: "Ex.: 20:00-22:00 ou N/A", required: true, value: config.community?.ranks?.settings?.doubleTime || "N/A" }
      ]));
    }
    if (interaction.customId === "community:ranks:settings:list") {
      const s = config.community?.ranks?.settings || {};
      const categories = (s.categories || []).map(id => {
        const channel = interaction.guild.channels.cache.get(id);
        return channel ? `${channel} (\`${id}\`)` : `\`${id}\``;
      });
      const roleTimes = (s.roleTimes || []).map(item => {
        const role = interaction.guild.roles.cache.get(item.roleId);
        const hours = Number(item.hours) || 0;
        return `${role ? `${role}` : `\`${item.roleId}\``}: \`${hours}h\``;
      });
      return interaction.reply({ embeds: [logEmbed("Listar Configurações - Rank Call", [
        `Status: ${s.enabled ? "Ativado" : "Desativado"}`,
        `Categorias/canais contáveis: ${(s.categories || []).length}`,
        categories.length ? `Lista de categorias/canais:\n${categories.join("\n")}` : "Lista de categorias/canais: Não definida",
        `Cargos configurados: ${(s.roleTimes || []).length}`,
        roleTimes.length ? `Lista de cargos/tempo:\n${roleTimes.join("\n")}` : "Lista de cargos/tempo: Não definida",
        `Tempo mutado conta?: ${s.mutedTimeCounts ? "Sim" : "Não"}`
      ].join("\n"), config.menuColor)], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:settings:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.settings = {
          enabled: true,
          mutedTimeCounts: false,
          categories: [],
          roleTimes: [],
          lastGlobalResetAt: null,
          doubleTime: "N/A"
        };
      });
      return interaction.update(communitySectionMenu(updated, "ranks_settings"));
    }
    if (interaction.customId === "community:ranks:call:channels") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:ranks:call:channelsSelect")
          .setPlaceholder("Selecione o canal da Rank Embed")
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o canal onde a Rank Embed será enviada e atualizada.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:call:resetTime") {
      return interaction.showModal(modal("modal:community:ranks:call:resetDays", "Tempo Reset", [
        { id: "days", label: "Dias para reset global", required: true, value: String(config.community?.ranks?.call?.resetDays || 60) }
      ]));
    }
    if (interaction.customId === "community:ranks:call:roles") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:ranks:call:rolesSelect")
          .setPlaceholder("Selecione cargos...")
          .setMinValues(1)
          .setMaxValues(10)
      );
      return interaction.reply({ content: "Selecione cargos que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:call:categories") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:ranks:settings:categoriesSelect")
          .setPlaceholder("Selecione canais...")
          .setChannelTypes(ChannelType.GuildCategory, ChannelType.GuildVoice, ChannelType.GuildStageVoice)
          .setMinValues(1)
          .setMaxValues(25)
      );
      return interaction.reply({ content: "Selecione categorias/canais para contagem de call.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:call:muted") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.settings.mutedTimeCounts = !cfg.community.ranks.settings.mutedTimeCounts;
      });
      return interaction.update(communitySectionMenu(updated, "ranks_call"));
    }
    if (interaction.customId === "community:ranks:call:top1") {
      const row = new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId("community:ranks:call:top1Select")
          .setPlaceholder("Selecione um cargo")
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o cargo Top1.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:call:list") {
      const c = config.community?.ranks?.call || {};
      const s = config.community?.ranks?.settings || {};
      const categories = (s.categories || []).map(id => {
        const channel = interaction.guild.channels.cache.get(id);
        return channel ? `${channel} (\`${id}\`)` : `\`${id}\``;
      });
      const roleTimes = (s.roleTimes || []).map(item => {
        const role = interaction.guild.roles.cache.get(item.roleId);
        const hours = Number(item.hours) || 0;
        return `${role ? `${role}` : `\`${item.roleId}\``}: \`${hours}h\``;
      });
      return interaction.reply({ embeds: [logEmbed("Listar Configurações - Rank Call", [
        `Status: ${c.enabled ? "Ativado" : "Desativado"}`,
        `Rank Embed: ${c.rankChannelId ? `<#${c.rankChannelId}>` : "Não definido"}`,
        `Cargo Top1: ${c.topRoleId ? `<@&${c.topRoleId}>` : "Não definido"}`,
        `Reset global (dias): ${Number(c.resetDays) || 60}`,
        `Categorias/canais contáveis: ${(s.categories || []).length}`,
        categories.length ? `Categorias/canais configurados:\n${categories.join("\n")}` : "Categorias/canais configurados: Não definido",
        `Cargos por tempo: ${(s.roleTimes || []).length}`,
        roleTimes.length ? `Cargos configurados:\n${roleTimes.join("\n")}` : "Cargos configurados: Não definido",
        `Tempo mutado conta?: ${s.mutedTimeCounts ? "Sim" : "Não"}`
      ].join("\n"), config.menuColor)], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:chat:channels") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:ranks:chat:channelsSelect")
          .setPlaceholder("Selecione canais...")
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(1)
          .setMaxValues(25)
      );
      return interaction.reply({ content: "Selecione canais que deseja adicionar ou remover.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:chat:messages") {
      return interaction.showModal(modal("modal:community:ranks:chat:messages", "Configurar Mensagens por Level", [
        { id: "value", label: "Mensagens por nível", required: true, value: String(config.community?.ranks?.chat?.messagesPerLevel || 100) }
      ]));
    }
    if (interaction.customId === "community:ranks:chat:levels") {
      return interaction.showModal(modal("modal:community:ranks:chat:levelRole", "Configurar Cargo por Nível", [
        { id: "role", label: "ID do cargo", required: true },
        { id: "level", label: "Nível", required: true }
      ]));
    }
    if (interaction.customId === "community:ranks:chat:log") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("community:ranks:chat:logSelect")
          .setPlaceholder("Selecione um canal")
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(1)
          .setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o canal de logs.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:chat:list") {
      const c = config.community?.ranks?.chat || {};
      const channels = (c.channelIds || []).map(id => {
        const channel = interaction.guild.channels.cache.get(id);
        return channel ? `${channel} (\`${id}\`)` : `\`${id}\``;
      });
      const levelRoles = (c.levelRoles || []).map(item => {
        const role = interaction.guild.roles.cache.get(item.roleId);
        const level = Number(item.level) || 0;
        return `${role ? `${role}` : `\`${item.roleId}\``}: \`nível ${level}\``;
      });
      return interaction.reply({ embeds: [logEmbed("Listar Configurações - Rank Chat", [
          `Status: ${c.enabled ? "Ativado" : "Desativado"}`,
          `Canais de contagem: ${(c.channelIds || []).length}`,
          channels.length ? `Canais configurados:\n${channels.join("\n")}` : "Canais configurados: Não definido",
          `Canal de logs: ${c.logChannelId ? `<#${c.logChannelId}>` : "Não definido"}`,
          `Mensagens por nível: ${Number(c.messagesPerLevel) || 100}`,
          `Cargos por nível: ${(c.levelRoles || []).length}`,
          levelRoles.length ? `Cargos configurados por nível:\n${levelRoles.join("\n")}` : "Cargos configurados por nível: Não definido"
        ].join("\n"), config.menuColor)], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:chat:deleteLevelRole") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.chat.levelRoles = [];
      });
      return interaction.update(communitySectionMenu(updated, "ranks_chat"));
    }
    if (interaction.customId === "community:ranks:user:log") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder().setCustomId("community:ranks:user:logSelect").setPlaceholder("Selecione um canal").setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o canal de logs.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:user:add" || interaction.customId === "community:ranks:user:remove" || interaction.customId === "community:ranks:user:set") {
      const mode = interaction.customId.split(":")[3];
      return interaction.showModal(modal(`modal:community:ranks:user:${mode}`, mode === "set" ? "Setar Level" : mode === "add" ? "Adicionar Level" : "Remover Level", [
        { id: "user", label: "ID do usuário", required: true },
        { id: "value", label: "Quantidade de níveis", required: true }
      ]));
    }
    if (interaction.customId === "community:ranks:user:blacklist") {
      return interaction.showModal(modal("modal:community:ranks:user:blacklist", "Blacklist de Usuário", [
        { id: "user", label: "ID do usuário", required: true }
      ]));
    }
    if (interaction.customId === "community:ranks:levelup:channel") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder().setCustomId("community:ranks:levelup:channelSelect").setPlaceholder("Selecione um canal").setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1)
      );
      return interaction.reply({ content: "Selecione o canal.", components: [row], flags: MessageFlags.Ephemeral });
    }
    if (interaction.customId === "community:ranks:levelup:message") {
      return interaction.showModal(modal("modal:community:ranks:levelup:message", "Definir Mensagem de Nível", [
        { id: "value", label: "Mensagem", required: true, style: TextInputStyle.Paragraph, value: config.community?.ranks?.levelUp?.message || "Ei {member}, você subiu para o nível {level}!" }
      ]));
    }
    if (interaction.customId === "community:ranks:levelup:time") {
      return interaction.showModal(modal("modal:community:ranks:levelup:time", "Setar Tempo de Exclusão", [
        { id: "value", label: "Segundos (0 para não excluir)", required: true, value: String(config.community?.ranks?.levelUp?.deleteAfterSeconds || 0) }
      ]));
    }
    if (interaction.customId === "community:ranks:levelup:reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.ranks.levelUp = {
          enabled: false,
          channelId: null,
          deleteAfterSeconds: 0,
          message: "Ei {member}, você subiu para o nível {level}!"
        };
      });
      return interaction.update(communitySectionMenu(updated, "ranks_levelup"));
    }
    if (interaction.customId === "community:ranks:chat:send") {
      const lines = buildTopLines(config.community?.ranks?.chat?.users || {}, "messages");
      await interaction.reply({ embeds: [logEmbed("Ranking de Mensagens", lines.join("\n"), config.menuColor)], flags: MessageFlags.Ephemeral }).catch(() => null);
      return null;
    }
    if (interaction.customId === "community:ranks:call:send") {
      const lines = buildTopLines(config.community?.ranks?.call?.users || {}, "seconds");
      await interaction.reply({ embeds: [buildCallRankingEmbed(interaction.guild, config, lines)], flags: MessageFlags.Ephemeral }).catch(() => null);
      return null;
    }

    return interaction.reply({ content: "Em Breve", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "botcall:set") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("botcall:setChannel")
        .setPlaceholder("Escolha a call 24/7")
        .setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
    );
    return interaction.update({ embeds: callPanel(interaction.guild, config).embeds, components: [row] });
  }

  if (interaction.customId === "botcall:connect") {
    const result = await connectCall24h(interaction.guild);
    if (!result.ok) return interaction.reply({ content: result.reason || "Não consegui conectar nessa call.", flags: MessageFlags.Ephemeral });
    const updated = markCall24hConnected(interaction.guild.id);
    await sendLog(interaction.guild, "basic", userLogEmbed("Bot conectado em call", interaction.member || interaction.user, [
      `Canal: ${result.channel}`,
      `Horário: <t:${Math.floor(Date.now() / 1000)}:T>`
    ], updated.menuColor));
    return interaction.update(callPanel(interaction.guild, updated));
  }

  if (interaction.customId === "botcall:disconnect") {
    disconnectCall24h(interaction.guild.id);
    const updated = markCall24hDisconnected(interaction.guild.id);
    await sendLog(interaction.guild, "basic", userLogEmbed("Bot desconectado da call", interaction.member || interaction.user, [
      "Ação: **desconectou o bot da call 24/7**",
      `Horário: <t:${Math.floor(Date.now() / 1000)}:T>`
    ], updated.menuColor));
    return interaction.update(callPanel(interaction.guild, updated));
  }

  if (interaction.customId === "botcall:close") {
    return interaction.message.delete().catch(() => interaction.update({ content: "Painel fechado.", embeds: [], components: [] }));
  }

  if (interaction.customId === "sales:back") return interaction.update(salesMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "salesTicket:backHome") return interaction.update(salesTicketMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "salesTicket:manageList") return interaction.update(salesTicketManageListMenu(config));
  if (interaction.customId === "salesTicket:openManage") {
    const panelId = config.sales?.ticket?.selectedPanelId || Object.keys(config.sales?.ticketPanels || {})[0];
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      if (!panelId || !view.ticketPanels?.[panelId]) return;
      view.ticket.selectedPanelId = panelId;
      view.ticketPanels[panelId].color = normalizeColor(view.ticketPanels[panelId].color, view.menuColor);
    });
    return interaction.update(salesTicketManageMenu(updated, panelId));
  }
  if (interaction.customId === "salesTicket:setCategory") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("salesTicket:setCategorySelect")
        .setPlaceholder("Escolha a categoria")
        .setChannelTypes(ChannelType.GuildCategory)
    );
    return interaction.update({ content: null, embeds: salesTicketManageMenu(config, config.sales?.ticket?.selectedPanelId).embeds, components: [row] });
  }
  if (interaction.customId === "salesTicket:setRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("salesTicket:setRolesSelect")
        .setPlaceholder("Escolha os cargos responsáveis")
        .setMinValues(1)
        .setMaxValues(5)
    );
    return interaction.update({ content: null, embeds: salesTicketManageMenu(config, config.sales?.ticket?.selectedPanelId).embeds, components: [row] });
  }
  if (interaction.customId === "salesTicket:setLogs") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("salesTicket:setLogsSelect")
        .setPlaceholder("Escolha o canal de logs")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: salesTicketManageMenu(config, config.sales?.ticket?.selectedPanelId).embeds, components: [row] });
  }
  if (interaction.customId === "salesTicket:reserveCategory") {
    const panelId = config.sales?.ticket?.selectedPanelId;
    const panel = panelId ? config.sales?.ticketPanels?.[panelId] : null;
    const embed = new EmbedBuilder()
      .setTitle("Ticket Reserva")
      .setColor(normalizeColor(panel?.color || config.menuColor))
      .setDescription([
        "Defina uma categoria secundária para os tickets.",
        "Quando a categoria principal atingir 50 canais, os próximos tickets serão criados automaticamente na categoria reserva.",
        "",
        `Categoria principal: ${panel?.categoryId ? `<#${panel.categoryId}>` : "`N/A`"}`,
        `Categoria reserva: ${panel?.reserveCategoryId ? `<#${panel.reserveCategoryId}>` : "`N/A`"}`
      ].join("\n"));
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("salesTicket:setReserveCategorySelect")
        .setPlaceholder("Escolha a categoria reserva")
        .setChannelTypes(ChannelType.GuildCategory)
    );
    return interaction.update({ embeds: [embed], components: [row] });
  }
  if (interaction.customId === "salesTicket:paymentRole") {
    const panelId = config.sales?.ticket?.selectedPanelId;
    const panel = panelId ? config.sales?.ticketPanels?.[panelId] : null;
    const embed = new EmbedBuilder()
      .setTitle("Cargo de Pgt")
      .setColor(normalizeColor(panel?.color || config.menuColor))
      .setDescription([
        "Defina aqui o cargo que o cliente vai receber automaticamente quando o pagamento Pix for aprovado.",
        "",
        `Cargo atual: ${panel?.paymentRoleId ? `<@&${panel.paymentRoleId}>` : "`N/A`"}`,
        "",
        "Após confirmar o pagamento, o bot adiciona esse cargo ao membro dono do ticket."
      ].join("\n"));
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("salesTicket:setPaymentRoleSelect")
        .setPlaceholder("Selecione o cargo para liberar após o pagamento")
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.update({ embeds: [embed], components: [row] });
  }
  if (interaction.customId === "salesTicket:images") return interaction.update(salesTicketImageMenu(config, config.sales?.ticket?.selectedPanelId));
  if (interaction.customId === "salesTicket:openTickets") return interaction.update(salesTicketOpenListMenu(config, config.sales?.ticket?.selectedPanelId));
  if (interaction.customId === "salesTicket:renamePanel") {
    const view = salesTicketConfigView(config);
    const panel = getTicketPanel(view, view.ticket.selectedPanelId);
    return interaction.showModal(modal("modal:salesTicketRename", "Renomear Ticket de Venda", [
      { id: "name", label: "Nome do ticket no menu", required: true, value: panel.name || "Ticket Venda" }
    ]));
  }
  if (interaction.customId === "salesTicket:toggleLimit") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) panel.ticketLimit = panel.ticketLimit === "panel" ? "global" : "panel";
    });
    return interaction.update(salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:schedule") {
    const view = salesTicketConfigView(config);
    const panel = getTicketPanel(view, view.ticket.selectedPanelId);
    return interaction.showModal(modal("modal:salesTicketSchedule", "Horários do ticket de venda", [
      { id: "schedule", label: "Horário ou N/A", value: panel.schedule || "N/A" }
    ]));
  }
  if (interaction.customId === "salesTicket:toggleButton") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) {
        panel.useButton = true;
        panel.useSelectMenu = false;
        panel.button = panel.button || { label: "Abrir Ticket de Venda", description: panel.description, emoji: null, color: "Success" };
      }
    });
    return interaction.update(salesTicketButtonMenu(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:toggleSelect") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) {
        panel.useSelectMenu = true;
        panel.useButton = false;
      }
    });
    return interaction.update(salesTicketSelectMenuPanel(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:toggleTopic") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) {
        panel.useTopic = !panel.useTopic;
        if (panel.useTopic) panel.categoryId = null;
      }
    });
    return interaction.update(salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:appearance") return interaction.update(salesTicketEmbedOverviewMenu(config, config.sales?.ticket?.selectedPanelId));
  if (interaction.customId === "salesTicket:embedPanel") return interaction.update(salesTicketEmbedConfigMenu(config, "panel"));
  if (interaction.customId === "salesTicket:embedInternal") return interaction.update(salesTicketEmbedConfigMenu(config, "internal"));
  if (interaction.customId === "salesTicket:automaticMessage") return interaction.update(salesTicketAutomaticMessageMenu(config, config.sales?.ticket?.selectedPanelId));
  if (interaction.customId === "salesTicket:buttonSave") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) {
        panel.useButton = true;
        panel.useSelectMenu = false;
      }
    });
    return interaction.update(salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:imageBanner" || interaction.customId === "salesTicket:imageThumbnail") {
    const field = interaction.customId === "salesTicket:imageBanner" ? "bannerImage" : "thumbnailImage";
    return promptTicketInput(interaction, "ticket:panelImage", `Envie a imagem para ${field === "bannerImage" ? "banner" : "thumbnail"} como anexo ou link.`, {
      field,
      returnTo: "images",
      scope: "sales",
      panelId: config.sales?.ticket?.selectedPanelId
    });
  }
  if (interaction.customId === "salesTicket:imageRemove") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (!panel) return;
      panel.bannerImage = null;
      panel.thumbnailImage = null;
      panel.image = null;
    });
    return interaction.update(salesTicketImageMenu(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:previewPanel") {
    const view = { ...config, ticket: config.sales?.ticket || {}, ticketPanels: config.sales?.ticketPanels || {}, tickets: config.sales?.tickets || {} };
    const panel = getTicketPanel(view, view.ticket.selectedPanelId);
    return interaction.reply({ embeds: [buildTicketEmbed(panel, "panel", view)], flags: MessageFlags.Ephemeral });
  }
  if (interaction.customId === "salesTicket:deletePanel") {
    const selectedPanelId = config.sales?.ticket?.selectedPanelId;
    if (!selectedPanelId || !config.sales?.ticketPanels?.[selectedPanelId]) {
      return interaction.reply({ content: "Selecione um ticket de venda criado antes de apagar.", flags: MessageFlags.Ephemeral });
    }
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      delete view.ticketPanels[selectedPanelId];
      view.ticket.selectedPanelId = Object.keys(view.ticketPanels)[0] || null;
    });
    return interaction.update(salesTicketManageListMenu(updated));
  }
  if (interaction.customId === "salesTicket:automaticToggle") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (!panel) return;
      panel.automaticMessage = { ...defaultTicketAutomaticMessage(), ...(panel.automaticMessage || {}) };
      panel.automaticMessage.enabled = panel.automaticMessage.enabled === false;
    });
    return interaction.update(salesTicketAutomaticMessageMenu(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:automaticReset") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) panel.automaticMessage = defaultTicketAutomaticMessage();
    });
    return interaction.update(salesTicketAutomaticMessageMenu(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:automaticEdit") {
    const view = salesTicketConfigView(config);
    const panel = getTicketPanel(view, view.ticket.selectedPanelId);
    const automaticMessage = panel.automaticMessage || defaultTicketAutomaticMessage();
    return interaction.showModal(modal("modal:salesTicketAutomaticMessage", "Mensagem Automática Venda", [
      { id: "title", label: "Título da embed", value: automaticMessage.title || "", maxLength: 256 },
      { id: "message", label: "Mensagem automática", style: TextInputStyle.Paragraph, required: false, value: automaticMessage.description || "", maxLength: 3000 },
      { id: "color", label: "Cor HEX", value: automaticMessage.color || panel.color || config.menuColor, maxLength: 20 },
      { id: "thumbnail", label: "Thumbnail URL opcional", value: automaticMessage.thumbnail || "", maxLength: 400 },
      { id: "image", label: "Imagem URL opcional", value: automaticMessage.image || "", maxLength: 400 }
    ]));
  }
  if (interaction.customId === "salesTicket:selectAdd") {
    return promptTicketInput(interaction, "ticket:selectOption", [
      "Envie os dados da opção no chat para salvar.",
      "Linha 1: título",
      "Linha 2: descrição",
      "Linha 3: emoji ou ID"
    ].join("\n"), { mode: "add", returnTo: "selectOption", scope: "sales", panelId: config.sales?.ticket?.selectedPanelId });
  }
  if (interaction.customId === "salesTicket:selectRemove") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel?.selectOptions?.length) {
        const removeId = panel.selectedSelectOptionId || panel.selectOptions[panel.selectOptions.length - 1].id;
        panel.selectOptions = panel.selectOptions.filter(option => option.id !== removeId);
        panel.selectedSelectOptionId = panel.selectOptions[0]?.id || null;
      }
    });
    return interaction.update(salesTicketSelectMenuPanel(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:selectEdit") {
    const panel = config.sales?.ticketPanels?.[config.sales?.ticket?.selectedPanelId];
    const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
    if (!option) return interaction.reply({ content: "Selecione uma opção primeiro.", flags: MessageFlags.Ephemeral });
    return promptTicketInput(interaction, "ticket:selectOption", [
      "Envie os dados da opção no chat para salvar.",
      "Linha 1: título",
      "Linha 2: descrição",
      "Linha 3: emoji ou ID"
    ].join("\n"), { mode: "edit", returnTo: "selectOption", scope: "sales", panelId: config.sales?.ticket?.selectedPanelId });
  }
  if (interaction.customId === "salesTicket:selectRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("salesTicket:selectRolesSelect")
        .setPlaceholder("Escolha cargos responsáveis desta opção")
        .setMinValues(0)
        .setMaxValues(5)
    );
    const optionId = config.sales?.ticketPanels?.[config.sales?.ticket?.selectedPanelId]?.selectedSelectOptionId;
    return interaction.update({ content: null, embeds: salesTicketSelectOptionMenu(config, optionId).embeds, components: [row] });
  }
  if (interaction.customId === "salesTicket:selectEmbed") {
    const panel = config.sales?.ticketPanels?.[config.sales?.ticket?.selectedPanelId];
    const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
    if (!option) return interaction.reply({ content: "Selecione uma opção primeiro.", flags: MessageFlags.Ephemeral });
    return promptTicketInput(interaction, "ticket:selectEmbed", [
      "Envie a embed interna desta opção no chat.",
      "Linha 1: título",
      "Linha 2: cor HEX",
      "Linha 3 em diante: descrição"
    ].join("\n"), { returnTo: "selectOption", scope: "sales", panelId: config.sales?.ticket?.selectedPanelId });
  }
  if (interaction.customId === "salesTicket:selectAdvanced") {
    const panel = config.sales?.ticketPanels?.[config.sales?.ticket?.selectedPanelId];
    const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
    if (!option) return interaction.reply({ content: "Selecione uma opção primeiro.", flags: MessageFlags.Ephemeral });
    return interaction.showModal(modal("modal:salesTicketSelectAdvanced", "Config avançada da opção", [
      { id: "category", label: "ID categoria opcional", value: option.categoryId || "" },
      { id: "prefix", label: "Prefixo do canal", value: option.channelPrefix || "ticket" },
      { id: "staff", label: "IDs cargos staff separados por vírgula", style: TextInputStyle.Paragraph, value: (option.roleIds || []).join(",") }
    ]));
  }
  if (interaction.customId === "salesTicket:selectRemoveCurrent") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (!panel?.selectedSelectOptionId) return;
      panel.selectOptions = (panel.selectOptions || []).filter(option => option.id !== panel.selectedSelectOptionId);
      panel.selectedSelectOptionId = panel.selectOptions[0]?.id || null;
    });
    return interaction.update(salesTicketSelectMenuPanel(updated, updated.sales.ticket.selectedPanelId));
  }
  if (interaction.customId === "salesTicket:buttonDescription") {
    return promptTicketInput(interaction, "ticket:buttonField", "Envie a descrição do botão no chat para salvar.", { field: "description", returnTo: "button", scope: "sales", panelId: config.sales?.ticket?.selectedPanelId });
  }
  if (interaction.customId === "salesTicket:buttonEmoji") {
    return promptTicketInput(interaction, "ticket:buttonField", "Envie o emoji ou ID no chat para salvar no botão.", { field: "emoji", returnTo: "button", scope: "sales", panelId: config.sales?.ticket?.selectedPanelId });
  }
  if (interaction.customId === "salesTicket:buttonColor") {
    return promptTicketInput(interaction, "ticket:buttonField", "Envie a cor do botão no chat: Primary, Secondary, Success ou Danger.", { field: "color", returnTo: "button", scope: "sales", panelId: config.sales?.ticket?.selectedPanelId });
  }
  if (interaction.customId === "salesFeedback:toggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.feedback.enabled = cfg.sales.feedback.enabled === false;
    });
    return interaction.update(salesFeedbackMenu(updated, interaction.user, interaction.client.user));
  }
  if (interaction.customId === "salesFeedback:setChannel") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("salesFeedback:channel")
        .setPlaceholder("Escolha o canal de feedback de venda")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: salesFeedbackMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
  }
  if (interaction.customId === "salesReports:toggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.reports.enabled = cfg.sales.reports.enabled === false;
    });
    return interaction.update(salesReportsMenu(updated, interaction.user, interaction.client.user));
  }
  if (interaction.customId === "salesReports:setChannel") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("salesReports:channel")
        .setPlaceholder("Escolha o canal de relatórios de venda")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: salesReportsMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
  }
  if (interaction.customId === "sales:autoProduct") return interaction.update(salesAutoMessageMenu(config));
  if (interaction.customId === "sales:logsProduct") return interaction.update(salesLogsMenu(config));
  if (interaction.customId === "sales:pix") return interaction.update(salesPixMenu(config));
  if (interaction.customId === "sales:productList") return interaction.update(salesProductListMenu(config));

  if (interaction.customId === "sales:pixChannels") {
    return interaction.update(salesChannelsMenu(config));
  }

  if (interaction.customId === "sales:pixRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("sales:rolesSelect")
        .setPlaceholder("Escolha os cargos responsáveis")
        .setMinValues(1)
        .setMaxValues(10)
    );
    return interaction.update({ content: null, embeds: salesPixMenu(config).embeds, components: [row] });
  }

  if (interaction.customId === "sales:pixMp") {
    return interaction.showModal(modal("modal:salesPixMp", "Mercado Pago", [
      { id: "token", label: "Token Mercado Pago", value: config.sales?.pix?.mercadoPagoToken || "", placeholder: "APP_USR-..." }
    ]));
  }

  if (interaction.customId === "sales:pixManual") {
    const pix = config.sales?.pix || {};
    return interaction.showModal(modal("modal:salesPixManual", "Configurar Pix Manual", [
      { id: "key", label: "Chave PIX ou deixar em branco para resetar", value: pix.manualKey || "", placeholder: "Ex: email@dominio.com" },
      { id: "message", label: "Mensagem enviada após a compra", style: TextInputStyle.Paragraph, value: pix.manualMessage || "" }
    ]));
  }

  if (interaction.customId === "sales:pixMode") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.pix.mode = cfg.sales.pix.mode === "mercadopago" ? "manual" : "mercadopago";
    });
    return interaction.update(salesPixMenu(updated));
  }

  if (interaction.customId === "sales:pixResetAll") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.pix = {
        mode: "manual",
        manualKey: null,
        manualMessage: "Envie o comprovante após o pagamento.",
        mercadoPagoToken: null
      };
      cfg.sales.managerRoleIds = [];
      cfg.sales.channels = {
        approvalsChannelId: null,
        pendingChannelId: null,
        saleCategoryId: null
      };
    });
    return interaction.update(salesPixMenu(updated));
  }

  if (interaction.customId === "sales:productCreateModal") {
    return interaction.showModal(modal("modal:salesProductCreate", "Cadastro de produtos", [
      { id: "name", label: "Informe o nome do produto", required: true },
      { id: "description", label: "Informe a descrição do produto", style: TextInputStyle.Paragraph, placeholder: "Opcional" },
      { id: "price", label: "Informe o valor do produto", required: true, placeholder: "0.5 | 2.0 | 20.50" }
    ]));
  }

  if (interaction.customId === "sales:productOpen") {
    const productId = config.sales?.selectedProductId || Object.keys(config.sales?.products || {})[0];
    if (!productId) return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
    return interaction.update(salesProductManageMenu(config, productId));
  }

  if (interaction.customId === "sales:productStockAdd") {
    const product = getSelectedSalesProduct(config);
    if (!product) return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
    return interaction.showModal(modal("modal:salesProductStock", "Adicionar estoque", [
      { id: "amount", label: "Quantidade para adicionar", required: true, value: "1" }
    ]));
  }

  if (interaction.customId === "sales:productStockReset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (product) product.stock = 0;
    });
    return interaction.update(salesProductManageMenu(updated, updated.sales.selectedProductId));
  }

  if (interaction.customId === "sales:productEdit") {
    const product = getSelectedSalesProduct(config);
    if (!product) return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
    return interaction.showModal(modal("modal:salesProductEdit", "Editar produto", [
      { id: "name", label: "Nome do produto", required: true, value: product.name || "" },
      { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, value: product.description || "" },
      { id: "price", label: "Valor", required: true, value: String(product.price || 0) }
    ]));
  }

  if (interaction.customId === "sales:productPanel") {
    const product = getSelectedSalesProduct(config);
    const panels = Object.entries(config.sales?.ticketPanels || {});
    if (!product) return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
    if (!panels.length) return interaction.reply({ content: "Crie um ticket de venda primeiro para vincular como Canal Venda.", flags: MessageFlags.Ephemeral });
    const select = new StringSelectMenuBuilder()
      .setCustomId("sales:productPanelSelect")
      .setPlaceholder("Escolha o ticket/canal de venda")
      .addOptions(panels.slice(0, 25).map(([id, panel]) => ({
        label: panel.name.slice(0, 100),
        value: id,
        description: (panel.title || "Painel de ticket").slice(0, 100),
        default: product.salePanelId === id
      })));
    return interaction.update({ content: null, embeds: salesProductManageMenu(config, config.sales.selectedProductId).embeds, components: [new ActionRowBuilder().addComponents(select)] });
  }

  if (interaction.customId === "sales:productOption") {
    const product = getSelectedSalesProduct(config);
    if (!product) return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
    const panels = config.sales?.ticketPanels || {};
    const panel = product.salePanelId ? panels[product.salePanelId] : null;
    const options = panel?.selectOptions || [];
    if (!panel || !options.length) return interaction.reply({ content: "Vincule o produto a um ticket de venda com menu de seleção e opções primeiro.", flags: MessageFlags.Ephemeral });
    const select = new StringSelectMenuBuilder()
      .setCustomId("sales:productOptionSelect")
      .setPlaceholder("Escolha a opção do menu ou painel inteiro")
      .addOptions(
        { label: "Painel inteiro", value: "panel", description: "Produto vale para qualquer abertura deste painel", default: !product.saleOptionId },
        ...options.slice(0, 24).map(option => ({
          label: option.title.slice(0, 100),
          value: option.id,
          description: (option.description || "Opcao de venda").slice(0, 100),
          default: product.saleOptionId === option.id
        }))
      );
    return interaction.update({ content: null, embeds: salesProductManageMenu(config, config.sales.selectedProductId).embeds, components: [new ActionRowBuilder().addComponents(select)] });
  }

  if (interaction.customId === "sales:productPaymentMode") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (!product) return;
      const budget = product.paymentMode === "budget" || product.sendQrCode === false;
      product.paymentMode = budget ? "fixed" : "budget";
      product.sendQrCode = budget;
      ensureUniqueSalesProductLink(cfg);
    });
    return interaction.update(salesProductManageMenu(updated, updated.sales.selectedProductId));
  }

  if (interaction.customId === "sales:productEmbed") {
    const product = getSelectedSalesProduct(config);
    if (!product) return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
    return interaction.showModal(modal("modal:salesProductEmbed", "Editar Embed do Produto", [
      { id: "title", label: "Título", value: product.embed?.title || product.name || "" },
      { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, value: product.embed?.description || product.description || "" },
      { id: "color", label: "Cor HEX", value: product.embed?.color || config.menuColor || "#2B6CFF" },
      { id: "thumbnail", label: "Thumbnail URL opcional", value: product.embed?.thumbnail || "" }
    ]));
  }

  if (interaction.customId === "sales:productDelete") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const id = cfg.sales.selectedProductId;
      if (id) delete cfg.sales.products[id];
      cfg.sales.selectedProductId = Object.keys(cfg.sales.products || {})[0] || null;
    });
    return interaction.update(salesProductListMenu(updated));
  }

  if (interaction.customId === "sales:productSync") {
    return interaction.reply({ content: "Produto sincronizado com as configurações atuais.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "sales:productSub") {
    return interaction.reply({ content: "Sub-produtos ainda não têm fluxo próprio nesta versão.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "sales:logsCloseMode") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (!product) return;
      product.saleLogs = defaultProductSaleLogs(product.saleLogs);
      product.saleLogs.closeMode = product.saleLogs.closeMode === "delete" ? "archive" : "delete";
    });
    return interaction.update(salesLogsMenu(updated));
  }

  if (interaction.customId === "sales:logsTicketMode") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (!product) return;
      product.saleLogs = defaultProductSaleLogs(product.saleLogs);
      product.saleLogs.ticketMode = product.saleLogs.ticketMode === "topic" ? "category" : "topic";
    });
    return interaction.update(salesLogsMenu(updated));
  }

  if (["sales:logsOpenCategory", "sales:logsClosedCategory", "sales:logsChannel"].includes(interaction.customId)) {
    const map = {
      "sales:logsOpenCategory": ["openCategoryId", "Escolha a categoria de tickets abertos", ChannelType.GuildCategory],
      "sales:logsClosedCategory": ["closedCategoryId", "Escolha a categoria de tickets fechados", ChannelType.GuildCategory],
      "sales:logsChannel": ["logChannelId", "Escolha o canal de logs de venda", ChannelType.GuildText]
    };
    const [field, placeholder, type] = map[interaction.customId];
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(`sales:logsSelect:${field}`)
        .setPlaceholder(placeholder)
        .setChannelTypes(type)
    );
    return interaction.update({ content: null, embeds: salesLogsMenu(config).embeds, components: [row] });
  }

  if (interaction.customId === "sales:autoToggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.autoMessage.enabled = cfg.sales.autoMessage.enabled === false;
    });
    return interaction.update(salesAutoMessageMenu(updated));
  }

  if (interaction.customId === "sales:autoEdit") {
    return interaction.showModal(modal("modal:salesAutoMessage", "AutoMsg Venda", [
      { id: "message", label: "Mensagem", style: TextInputStyle.Paragraph, required: true, value: config.sales?.autoMessage?.message || "" }
    ]));
  }

  if (interaction.customId.startsWith("log:set:")) {
    const key = interaction.customId.split(":")[2];
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(`log:channel:${key}`)
        .setPlaceholder("Escolha o canal de log")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: logMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
  }

  if (interaction.customId === "log:setAll") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("log:channel:all")
        .setPlaceholder("Escolha o canal para todos os logs")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: logMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
  }

  if (interaction.customId === "log:disableAll") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      for (const key of Object.keys(cfg.logs || {})) cfg.logs[key] = null;
    });
    return interaction.update(logMenu(updated, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "server:back") return interaction.update(serverMenu(config, interaction.user, interaction.client.user));
  if (interaction.customId === "server:placeholder") {
    return interaction.reply({ content: "Essa parte visual já está criada. A configuração avançada entra na próxima etapa.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "server:cleanupToggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.messageCleanup.enabled = !cfg.messageCleanup.enabled;
    });
    await interaction.update(serverSectionMenu(updated, "messagecleanup"));
    return sendLog(interaction.guild, "basic", userLogEmbed("Limpeza de mensagens atualizada", interaction.member || interaction.user, [
      `Status: **${updated.messageCleanup.enabled ? "ativada" : "desativada"}**`,
      `Horário: **${updated.messageCleanup.time || "03:00"}**`
    ], updated.menuColor));
  }

  if (interaction.customId === "server:cleanupTargets") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("server:cleanupTargetSelect")
        .setPlaceholder("Escolha canais e categorias")
        .setChannelTypes(
          ChannelType.GuildText,
          ChannelType.GuildAnnouncement,
          ChannelType.GuildCategory,
          ChannelType.GuildVoice,
          ChannelType.GuildStageVoice
        )
        .setMinValues(1)
        .setMaxValues(25)
    );
    return interaction.update({ content: null, embeds: serverSectionMenu(config, "messagecleanup").embeds, components: [row] });
  }

  if (interaction.customId === "server:cleanupTime") {
    return interaction.showModal(modal("modal:cleanupTime", "Horário da limpeza", [
      { id: "time", label: "Horário diário HH:MM", required: true, value: config.messageCleanup?.time || "03:00", placeholder: "03:00" }
    ]));
  }

  if (interaction.customId === "server:cleanupEmbed") {
    const warning = config.messageCleanup?.warningEmbed || {};
    return interaction.showModal(modal("modal:cleanupEmbed", "Embed de aviso", [
      { id: "title", label: "Título", required: true, value: warning.title || "Limpeza de mensagens" },
      { id: "description", label: "Mensagem", style: TextInputStyle.Paragraph, required: true, value: warning.description || "Este canal será limpo em 10 segundos." },
      { id: "color", label: "Cor HEX", required: true, value: warning.color || config.menuColor || "#2B6CFF" },
      { id: "image", label: "Imagem URL opcional", value: warning.image || "" },
      { id: "footer", label: "Rodapé", value: warning.footer || "Nox Tweaks" }
    ]));
  }

  if (interaction.customId === "server:cleanupList") {
    const targets = config.messageCleanup?.targets || [];
    const lines = targets.map((target, index) => `${index + 1}. ${formatCleanupTarget(interaction.guild, target)}`);
    return interaction.reply({ content: lines.length ? lines.join("\n") : "Nenhum canal ou categoria configurado.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "server:cleanupReset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.messageCleanup.enabled = false;
      cfg.messageCleanup.targets = [];
      cfg.messageCleanup.time = "03:00";
      cfg.messageCleanup.warningEmbed = {
        title: "Limpeza de mensagens",
        description: "Este canal será limpo em 10 segundos.",
        color: "#2B6CFF",
        image: null,
        thumbnail: null,
        footer: "Nox Tweaks"
      };
      cfg.messageCleanup.lastRunDate = null;
    });
    return interaction.update(serverSectionMenu(updated, "messagecleanup"));
  }

  if (interaction.customId === "server:autoroleToggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.autoRole.enabled = !cfg.autoRole.enabled;
    });
    await interaction.update(serverSectionMenu(updated, "autorole"));
    return sendLog(interaction.guild, "basic", userLogEmbed("Autocargo atualizado", interaction.member || interaction.user, [
      `Status: **${updated.autoRole.enabled ? "ativado" : "desativado"}**`
    ], updated.menuColor));
  }

  if (interaction.customId === "server:autorole") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("server:autoroleSelect:member")
        .setPlaceholder("Escolha o cargo de membro")
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.update({ content: null, embeds: serverSectionMenu(config, "autorole").embeds, components: [row] });
  }

  if (interaction.customId === "server:autoroleBot" || interaction.customId === "server:autoroleBooster") {
    const type = interaction.customId === "server:autoroleBot" ? "bot" : "booster";
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId(`server:autoroleSelect:${type}`)
        .setPlaceholder(type === "bot" ? "Escolha o cargo de bot" : "Escolha o cargo de booster")
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.update({ content: null, embeds: serverSectionMenu(config, "autorole").embeds, components: [row] });
  }

  if (["server:autoreactionsToggle", "server:userreactionsToggle", "server:automessageToggle"].includes(interaction.customId)) {
    const map = {
      "server:autoreactionsToggle": ["autoReactions", "autoreactions"],
      "server:userreactionsToggle": ["userReactions", "userreactions"],
      "server:automessageToggle": ["autoMessages", "automessage"]
    };
    const [configKey, section] = map[interaction.customId];
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg[configKey].enabled = !cfg[configKey].enabled;
    });
    return interaction.update(serverSectionMenu(updated, section));
  }

  if (interaction.customId === "server:welcomeToggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.enabled = !cfg.welcome.enabled;
    });
    return interaction.update(serverSectionMenu(updated, "welcome"));
  }

  if (interaction.customId === "server:welcomeChannel") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("server:welcomeChannelSelect")
        .setPlaceholder("Escolha o canal de bem-vindo")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: serverSectionMenu(config, "welcome").embeds, components: [row] });
  }

  if (interaction.customId === "server:welcomeMode") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.mode = cfg.welcome.mode === "Embed" ? "Normal" : "Embed";
    });
    return interaction.update(serverSectionMenu(updated, "welcome"));
  }

  if (interaction.customId === "server:welcomeTime") {
    return interaction.showModal(modal("modal:welcomeTime", "Tempo do bem-vindo", [
      { id: "seconds", label: "Tempo para apagar em segundos", required: true, value: String(config.welcome?.deleteAfter || 30) }
    ]));
  }

  if (interaction.customId === "server:welcomeMessage") {
    return interaction.showModal(modal("modal:welcomeMessage", "Mensagem de bem-vindo", [
      { id: "message", label: "Mensagem", style: TextInputStyle.Paragraph, required: true, value: config.welcome?.message || "" }
    ]));
  }

  if (interaction.customId === "server:welcomeDm") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.dmEnabled = !cfg.welcome.dmEnabled;
    });
    return interaction.update(serverSectionMenu(updated, "welcome"));
  }

  if (interaction.customId === "server:welcomeResetMessage") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.message = "Bem-vindo {member} ao {servername}!";
    });
    return interaction.update(serverSectionMenu(updated, "welcome"));
  }

  if (interaction.customId === "server:welcomeResetChannel") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.channelId = null;
    });
    return interaction.update(serverSectionMenu(updated, "welcome"));
  }

  if (interaction.customId === "server:welcomePreview") {
    const text = formatTemplate(config.welcome?.message, interaction.member);
    const embed = logEmbed("Bem-vindo", text, config.menuColor);
    if (config.welcome?.image) embed.setImage(config.welcome.image);
    const payload = config.welcome?.mode === "Embed"
      ? { embeds: [embed], flags: MessageFlags.Ephemeral }
      : { content: text, flags: MessageFlags.Ephemeral };
    return interaction.reply(payload);
  }

  if (interaction.customId === "server:welcomeImage") {
    setUploadSession(interaction.guild.id, interaction.user.id, "welcomeImage");
    return interaction.reply({ content: "Envie a imagem de boas-vindas como anexo em até 5 minutos.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "server:welcomeClearImage") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.image = null;
    });
    return interaction.update(serverSectionMenu(updated, "welcome"));
  }

  if (interaction.customId === "server:autoreactionAdd") {
    return interaction.showModal(modal("modal:autoReactionAdd", "Adicionar auto reação", [
      { id: "channel", label: "ID do canal ou vazio para todos" },
      { id: "emoji", label: "Emoji(s) separados por espaço", required: true }
    ]));
  }

  if (interaction.customId === "server:autoreactionList") {
    const items = config.autoReactions?.items || [];
    return interaction.reply({ content: items.length ? items.map((item, i) => `${i + 1}. Canal: ${item.channelId ? `<#${item.channelId}>` : "todos"} | Emojis: ${item.emojis.join(" ")}`).join("\n") : "Nenhuma auto reação configurada.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "server:autoreactionRemove") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.autoReactions.items = [];
    });
    return interaction.update(serverSectionMenu(updated, "autoreactions"));
  }

  if (interaction.customId === "server:userreactionChannels") {
    return interaction.showModal(modal("modal:userReactionChannels", "Canais permitidos", [
      { id: "channels", label: "IDs dos canais separados por vírgula", style: TextInputStyle.Paragraph, value: (config.userReactions?.channels || []).join(",") }
    ]));
  }

  if (interaction.customId === "server:userreactionUsers") {
    return interaction.showModal(modal("modal:userReactionUsers", "Reações por usuário", [
      { id: "user", label: "ID do usuário", required: true },
      { id: "emojis", label: "Emoji(s) separados por espaço", required: true }
    ]));
  }

  if (interaction.customId === "server:userreactionList") {
    const users = Object.entries(config.userReactions?.users || {});
    return interaction.reply({ content: users.length ? users.map(([id, emojis]) => `<@${id}>: ${emojis.join(" ")}`).join("\n") : "Nenhuma reação por usuário configurada.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "server:automessageAdd") {
    return interaction.showModal(modal("modal:autoMessageAdd", "Auto mensagem", [
      { id: "channel", label: "ID do canal", required: true },
      { id: "interval", label: "Intervalo em minutos", value: "60", required: true },
      { id: "mode", label: "normal ou embed", value: "normal", required: true },
      { id: "message", label: "Mensagem", style: TextInputStyle.Paragraph, required: true }
    ]));
  }

  if (interaction.customId === "server:automessageList") {
    const items = config.autoMessages?.items || [];
    return interaction.reply({ content: items.length ? items.map((item, i) => `${i + 1}. <#${item.channelId}> | ${item.intervalMinutes}min | ${item.mode} | ${item.enabled ? "on" : "off"}`).join("\n") : "Nenhuma auto mensagem configurada.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "server:automessageReset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.autoMessages.items = [];
      cfg.autoMessages.selectedItemId = null;
    });
    return interaction.update(serverSectionMenu(updated, "automessage"));
  }

  if (interaction.customId === "custom:prefix") {
    return interaction.showModal(modal("modal:prefix", "Alterar prefixo", [
      { id: "prefix", label: "Novo prefixo", required: true, value: config.prefix }
    ]));
  }

  if (interaction.customId === "custom:language") {
    return interaction.showModal(modal("modal:language", "Alterar idioma", [
      { id: "language", label: "Idioma", required: true, value: config.language || "pt-br" }
    ]));
  }

  if (interaction.customId === "custom:nickname") {
    return interaction.showModal(modal("modal:nickname", "Alterar nickname", [
      { id: "name", label: "Novo nickname/nome", required: true, value: interaction.client.user.username }
    ]));
  }

  if (interaction.customId === "custom:bot") {
    return interaction.showModal(modal("modal:bot", "Personalizar bot", [
      { id: "name", label: "Nome do bot", value: interaction.client.user.username },
      { id: "avatar", label: "URL do icon/avatar" },
      { id: "banner", label: "URL do banner" }
    ]));
  }

  if (interaction.customId === "custom:defaultEmbed") {
    return interaction.showModal(modal("modal:menuColor", "Cor Menu", [
      { id: "color", label: "Cor HEX", required: true, value: config.menuColor || "#2B6CFF" }
    ]));
  }

  if (interaction.customId === "custom:iconFile") {
    setUploadSession(interaction.guild.id, interaction.user.id, "avatar");
    return interaction.reply({ content: "Envie uma imagem anexada neste canal em até 5 minutos para virar o ícone do bot.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "custom:bannerFile") {
    setUploadSession(interaction.guild.id, interaction.user.id, "banner");
    return interaction.reply({ content: "Envie uma imagem anexada neste canal em até 5 minutos para virar o banner do bot.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "security:back") {
    return interaction.update(securityMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "security:blockedMessages:toggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.blockMessages = cfg.security.blockMessages || defaultBlockedMessagesConfig();
      cfg.security.blockMessages.enabled = !cfg.security.blockMessages.enabled;
    });
    return interaction.update(securityOptionMenu(updated, "blockedMessages", interaction.client.user));
  }

  if (interaction.customId === "security:blockedMessages:addWords" || interaction.customId === "security:blockedMessages:removeWords") {
    setUploadSession(interaction.guild.id, interaction.user.id, interaction.customId, {
      panelChannelId: interaction.channelId,
      panelMessageId: interaction.message?.id || null,
      panelSection: "blockedMessages"
    });
    const mode = interaction.customId.endsWith("addWords") ? "adicionar" : "remover";
    return interaction.reply({
      content: `Envie no chat as palavras para ${mode}, separadas por vírgula ou linha.\nVocê pode mandar até 100 por vez e o total não pode passar de 3000.\nPara cancelar, digite: \`cancelar\``,
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.customId === "security:blockedMessages:addChannels" || interaction.customId === "security:blockedMessages:removeChannels") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(interaction.customId === "security:blockedMessages:addChannels" ? "security:blockedMessages:addChannelsSelect" : "security:blockedMessages:removeChannelsSelect")
        .setPlaceholder("Selecione canais ou categorias")
        .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildCategory)
        .setMinValues(1)
        .setMaxValues(10)
    );
    return interaction.update({
      content: "Selecione os canais ou categorias de exceção.",
      embeds: interaction.message.embeds,
      components: [row]
    });
  }

  if (interaction.customId === "security:blockedMessages:addRoles" || interaction.customId === "security:blockedMessages:removeRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId(interaction.customId === "security:blockedMessages:addRoles" ? "security:blockedMessages:addRolesSelect" : "security:blockedMessages:removeRolesSelect")
        .setPlaceholder("Selecione os cargos de exceção")
        .setMinValues(1)
        .setMaxValues(10)
    );
    return interaction.update({
      content: "Selecione os cargos de exceção.",
      embeds: interaction.message.embeds,
      components: [row]
    });
  }

  if (interaction.customId === "security:blockedMessages:logs") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("security:blockedMessages:logsSelect")
        .setPlaceholder("Escolha o canal de logs")
        .setChannelTypes(ChannelType.GuildText)
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.update({ content: "Selecione o canal de logs.", embeds: interaction.message.embeds, components: [row] });
  }

  if (interaction.customId === "security:blockedMessages:actionSelect") {
    const action = interaction.values?.[0];
    if (!["delete", "kick", "ban"].includes(action)) {
      return interaction.reply({ content: "Selecione uma ação válida.", flags: MessageFlags.Ephemeral });
    }
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.blockMessages = cfg.security.blockMessages || defaultBlockedMessagesConfig();
      cfg.security.blockMessages.action = action;
    });
    return interaction.update(securityOptionMenu(updated, "blockedMessages", interaction.client.user));
  }

  if (interaction.customId === "security:blockedMessages:action") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.blockMessages = cfg.security.blockMessages || defaultBlockedMessagesConfig();
      const current = cfg.security.blockMessages.action || "delete";
      const index = BLOCK_MESSAGE_ACTIONS.indexOf(current);
      cfg.security.blockMessages.action = BLOCK_MESSAGE_ACTIONS[(index + 1) % BLOCK_MESSAGE_ACTIONS.length];
    });
    return interaction.update(securityOptionMenu(updated, "blockedMessages", interaction.client.user));
  }

  if (interaction.customId === "security:blockedMessages:list") {
    const updated = getGuildConfig(interaction.guild.id);
    const words = normalizeBlockedWords(updated.security?.blockMessages?.words || []);
    const text = words.map((word, index) => `${index + 1}. ${word}`).join("\n");
    const embeds = buildBlockedMessagesListEmbeds(updated);
    if (text.length > 3500 || embeds.length > 10) {
      const file = new AttachmentBuilder(Buffer.from(text, "utf8"), { name: "palavras-bloqueadas.txt" });
      return interaction.reply({
        embeds: [logEmbed("Palavras - Configurações", [
          `Palavras bloqueadas: **${words.length}**`,
          `Canais de exceção: **${(updated.security?.blockMessages?.allowedChannelIds || []).length}**`,
          `Cargos de exceção: **${(updated.security?.blockMessages?.allowedRoleIds || []).length}**`
        ].join("\n"), updated.menuColor)],
        files: [file],
        flags: MessageFlags.Ephemeral
      });
    }
    return interaction.reply({ embeds, flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "security:blockedMessages:reset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.blockMessages = defaultBlockedMessagesConfig();
    });
    return interaction.update(securityOptionMenu(updated, "blockedMessages", interaction.client.user));
  }

  if (interaction.customId === "security:inviteCleanup:toggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.inviteCleanup = cfg.security.inviteCleanup || defaultInviteCleanupConfig();
      cfg.security.inviteCleanup.enabled = !cfg.security.inviteCleanup.enabled;
    });
    return interaction.update(securityOptionMenu(updated, "inviteCleanup", interaction.client.user));
  }

  if (interaction.customId === "security:inviteCleanup:logs") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("security:inviteCleanup:logsSelect")
        .setPlaceholder("Escolha o canal de logs")
        .setChannelTypes(ChannelType.GuildText)
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.update({ content: "Selecione o canal de logs para a limpeza de convites.", embeds: interaction.message.embeds, components: [row] });
  }

  if (interaction.customId === "security:inviteCleanup:interval") {
    const currentMinutes = Math.max(1, Number(config.security?.inviteCleanup?.intervalMinutes) || 60);
    return interaction.showModal(modal("modal:security:inviteCleanup:interval", "Intervalo da limpeza de convites", [
      { id: "minutes", label: "A cada quantos minutos?", required: true, value: String(currentMinutes), placeholder: "60" }
    ]));
  }

  if (interaction.customId === "security:inviteCleanup:roles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("security:inviteCleanup:rolesSelect")
        .setPlaceholder("Selecione os cargos permitidos")
        .setMinValues(1)
        .setMaxValues(10)
    );
    return interaction.update({ content: "Selecione os cargos permitidos para criar convites.", embeds: interaction.message.embeds, components: [row] });
  }

  if (interaction.customId === "security:inviteCleanup:reset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.inviteCleanup = defaultInviteCleanupConfig();
    });
    return interaction.update(securityOptionMenu(updated, "inviteCleanup", interaction.client.user));
  }

  if (interaction.customId.startsWith("security:set:")) {
    const [, , key, state] = interaction.customId.split(":");
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      if (key === "antiMassCreateEnabled") {
        cfg.security.antiMassCreate = cfg.security.antiMassCreate || {};
        cfg.security.antiMassCreate.enabled = state === "on";
      } else {
        cfg.security[key] = state === "on";
      }
    });
    await sendLog(interaction.guild, "security", userLogEmbed("Segurança atualizada", interaction.member || interaction.user, [
      `Proteção: \`${key}\``,
      `Status: **${state === "on" ? "on" : "off"}**`
    ], updated.menuColor));
    return interaction.update(securityOptionMenu(updated, key, interaction.client.user));
  }

  if (interaction.customId.startsWith("security:backup:toggle:")) {
    const state = interaction.customId.endsWith(":on");
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.configBackups = cfg.security.configBackups || {};
      cfg.security.configBackups.enabled = state;
    });
    return interaction.update(securityOptionMenu(updated, "backupRestoreAuto", interaction.client.user));
  }

  if (interaction.customId === "security:backup:setLogs") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("security:backup:setLogsSelect")
        .setPlaceholder("Escolha o canal de logs do backup")
        .setChannelTypes(ChannelType.GuildText)
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.update({ content: "Selecione abaixo o canal de logs do backup.", embeds: interaction.message.embeds, components: [row] });
  }

  if (interaction.customId === "security:backup:setRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("security:backup:setRolesSelect")
        .setPlaceholder("Escolha os cargos permitidos")
        .setMinValues(1)
        .setMaxValues(10)
    );
    return interaction.update({ content: "Selecione os cargos permitidos para restore.", embeds: interaction.message.embeds, components: [row] });
  }

  if (interaction.customId === "security:backup:setInterval") {
    const currentHours = Math.max(1, Math.floor((Number(config.security?.configBackups?.intervalMinutes) || 360) / 60));
    return interaction.showModal(modal("modal:securityBackupInterval", "Intervalo do Backup", [
      { id: "hours", label: "Backup a cada X horas", required: true, value: String(currentHours) }
    ]));
  }

  if (interaction.customId === "security:backup:reset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.configBackups = {
        enabled: true,
        intervalMinutes: 360,
        keep: 20,
        channelId: null,
        allowedRoleIds: [],
        lastBackupAt: null
      };
    });
    return interaction.update(securityOptionMenu(updated, "backupRestoreAuto", interaction.client.user));
  }

  if (interaction.customId === "security:antiban:setProtectedRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("security:antiban:setProtectedRolesSelect")
        .setPlaceholder("Escolha cargos para proteção Ant Ban")
        .setMinValues(1)
        .setMaxValues(10)
    );
    return interaction.update({ content: "Selecione os cargos protegidos pelo Ant Ban.", embeds: interaction.message.embeds, components: [row] });
  }

  if (interaction.customId === "security:antiban:setAllowedRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("security:antiban:setAllowedRolesSelect")
        .setPlaceholder("Escolha cargos permitidos para executar ban")
        .setMinValues(1)
        .setMaxValues(10)
    );
    return interaction.update({ content: "Selecione os cargos permitidos no Anti Ban.", embeds: interaction.message.embeds, components: [row] });
  }

  if (interaction.customId === "security:antiban:list") {
    const protectedRoles = (config.security?.antiBanConfig?.protectedRoleIds || []).map(id => `<@&${id}>`).join(", ") || "`Não Definido`";
    const allowedRoles = (config.security?.antiBanConfig?.allowedExecutorRoleIds || []).map(id => `<@&${id}>`).join(", ") || "`Não Definido`";
    return interaction.reply({
      embeds: [logEmbed("Listar Configurações - Anti Ban", [
        `Cargos com Ant Ban: ${protectedRoles}`,
        `Cargos Permitidos: ${allowedRoles}`,
        `Logs: ${config.logs?.security ? `<#${config.logs.security}>` : "`Não definido`"}`
      ].join("\n"), config.menuColor)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (interaction.customId === "security:antiban:reset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.antiBanConfig = {
        protectedRoleIds: [],
        allowedExecutorRoleIds: []
      };
    });
    return interaction.update(securityOptionMenu(updated, "antiBan", interaction.client.user));
  }

  if (interaction.customId.startsWith("security:setLogChannel:")) {
    const [, , key] = interaction.customId.split(":");
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(`security:setLogChannelSelect:${key || "enabled"}`)
        .setPlaceholder("Escolha o canal de logs de segurança")
        .setChannelTypes(ChannelType.GuildText)
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.update({
      content: "Selecione abaixo o canal de logs para segurança.",
      embeds: interaction.message.embeds,
      components: [row]
    });
  }

  if (interaction.customId === "security:settings") {
    return interaction.showModal(modal("modal:securitySettings", "Punições e limites", [
      { id: "action", label: "Ação: delete, timeout, kick, ban, log", value: config.security.action || "timeout", required: true },
      { id: "spam", label: "Spam: limite,janelaSeg. Ex: 4,2", value: `${config.security.spamLimit || 4},${config.security.spamWindowSeconds || 2}`, required: true },
      { id: "timeout", label: "Timeout em segundos", value: String(config.security.timeoutSeconds || 60), required: true },
      { id: "observe", label: "Modo observar: sim ou não", value: config.security.observeOnly ? "sim" : "não", required: true }
    ]));
  }

  if (interaction.customId.startsWith("embededit:")) {
    const [, action, ownerId] = interaction.customId.split(":");
    if (interaction.user.id !== ownerId && !hasMenuAccess(interaction.member)) {
      return interaction.reply({ content: "Apenas quem abriu o editor ou alguém com acesso ao menu pode usar isso.", flags: MessageFlags.Ephemeral });
    }
    const session = getEmbedSession(interaction.guild.id, ownerId);
    if (!session) return interaction.reply({ content: "Sessão de embed expirada. Use o comando novamente.", flags: MessageFlags.Ephemeral });

    if (action === "edit") {
      return interaction.showModal(modal(`modal:embedEdit:${ownerId}`, "Editar embed", [
        { id: "title", label: "Título", value: session.title || "" },
        { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, value: session.description || "" },
        { id: "color", label: "Cor HEX", value: session.color || "#2B6CFF" },
        { id: "image", label: "URL da imagem ou GIF", value: session.image || "" },
        { id: "footer", label: "Rodapé", value: session.footer || "" }
      ]));
    }

    const channel = interaction.guild.channels.cache.get(session.channelId);
    if (!channel?.isTextBased()) return interaction.reply({ content: "Canal da embed não encontrado.", flags: MessageFlags.Ephemeral });

    if (action === "update") {
      const message = await channel.messages.fetch(session.messageId).catch(() => null);
      if (!message) {
        deleteEmbedMessageSnapshot(interaction.guild.id, session.messageId);
        return interaction.reply({ content: "Mensagem original não encontrada. O registro salvo foi limpo.", flags: MessageFlags.Ephemeral });
      }
      await message.edit({ embeds: [buildSessionEmbed(session)] }).catch(() => null);
      saveEmbedMessageSnapshot(interaction.guild.id, session, {
        channelId: message.channelId,
        messageId: message.id
      });
      return interaction.update(embedBuilderPanel(session, ownerId));
    }

    if (action === "send") {
      const sent = await channel.send({ embeds: [buildSessionEmbed(session)] });
      saveEmbedMessageSnapshot(interaction.guild.id, session, {
        channelId: sent.channelId,
        messageId: sent.id
      });
      return interaction.update(embedBuilderPanel(session, ownerId));
    }
  }

  if (interaction.customId.startsWith("embedbuilder:")) {
    const [, action, ownerId] = interaction.customId.split(":");
    if (interaction.user.id !== ownerId && !hasMenuAccess(interaction.member)) {
      return interaction.reply({ content: "Apenas quem abriu o editor ou alguém com acesso ao menu pode usar isso.", flags: MessageFlags.Ephemeral });
    }

    const session = getEmbedSession(interaction.guild.id, ownerId);
    if (!session) return interaction.reply({ content: "Sessão de embed expirada. Use o comando novamente.", flags: MessageFlags.Ephemeral });

    if (action === "preview") {
      const panel = embedBuilderPanel(session, ownerId);
      return interaction.update({ embeds: [buildSessionEmbed(session), ...panel.embeds], components: panel.components });
    }

    if (action === "cancel") {
      return interaction.message.delete().catch(() => interaction.update({ content: "Editor cancelado.", embeds: [], components: [] }));
    }

    const channel = interaction.guild.channels.cache.get(session.channelId);
    if (!channel?.isTextBased()) return interaction.reply({ content: "Canal da embed não encontrado.", flags: MessageFlags.Ephemeral });

    if (action === "send") {
      if (session.changelogMode) {
        const row = new ActionRowBuilder().addComponents(
          new ChannelSelectMenuBuilder()
            .setCustomId(`dev:changelog:channelSelect:${ownerId}`)
            .setPlaceholder("Selecione canais...")
            .setChannelTypes(ChannelType.GuildText)
            .setMinValues(1)
            .setMaxValues(1)
        );
        return interaction.reply({
          content: "Selecione o canal para enviar o changelog.",
          components: [row],
          flags: MessageFlags.Ephemeral
        });
      }
      if (session.messageId) {
        const targetMessage = await channel.messages.fetch(session.messageId).catch(() => null);
        if (!targetMessage) {
          deleteEmbedMessageSnapshot(interaction.guild.id, session.messageId);
          return interaction.reply({ content: "Mensagem original não encontrada. O registro salvo foi limpo.", flags: MessageFlags.Ephemeral });
        }
        await targetMessage.edit({ embeds: [buildSessionEmbed(session)], components: buildSessionComponents(session) });
        saveEmbedMessageSnapshot(interaction.guild.id, session, {
          channelId: targetMessage.channelId,
          messageId: targetMessage.id
        });
        return interaction.update(embedBuilderPanel(session, ownerId));
      }
      const sent = await channel.send({ embeds: [buildSessionEmbed(session)], components: buildSessionComponents(session) });
      session.messageId = sent.id;
      session.channelId = sent.channelId;
      session.mode = "edit";
      saveEmbedMessageSnapshot(interaction.guild.id, session, {
        channelId: sent.channelId,
        messageId: sent.id
      });
      return interaction.update(embedBuilderPanel(session, ownerId));
    }
  }

  if (interaction.customId === "ticket:createPanel") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("ticket:createChannel")
        .setPlaceholder("Escolha o canal do painel")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: ticketMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
  }

  if (interaction.customId === "ticket:closeEditor") {
    return interaction.message.delete().catch(() => interaction.update({ content: "Painel apagado.", embeds: [], components: [] }));
  }

  if (interaction.customId === "ticket:backHome") return interaction.update(ticketMenu(config));
  if (interaction.customId === "ticket:manageList") return interaction.update(ticketManageListMenu(config));
  if (interaction.customId === "ticket:openManage") {
    const panelId = config.ticket.selectedPanelId || Object.keys(config.ticketPanels || {})[0];
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      if (!panelId || !cfg.ticketPanels?.[panelId]) return;
      cfg.ticket.selectedPanelId = panelId;
      cfg.ticketPanels[panelId].color = normalizeColor(cfg.ticketPanels[panelId].color, cfg.menuColor);
      if (cfg.ticketPanels[panelId].panelEmbed?.color) {
        cfg.ticketPanels[panelId].panelEmbed.color = normalizeColor(cfg.ticketPanels[panelId].panelEmbed.color, cfg.ticketPanels[panelId].color);
      }
      if (cfg.ticketPanels[panelId].internalEmbed?.color) {
        cfg.ticketPanels[panelId].internalEmbed.color = normalizeColor(cfg.ticketPanels[panelId].internalEmbed.color, cfg.ticketPanels[panelId].color);
      }
    });
    return interaction.update(ticketManageMenu(updated, panelId));
  }

  if (interaction.customId === "ticket:setCategory") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("ticket:setCategorySelect")
        .setPlaceholder("Escolha a categoria")
        .setChannelTypes(ChannelType.GuildCategory)
    );
    return interaction.update({ content: null, embeds: ticketManageMenu(config, config.ticket.selectedPanelId).embeds, components: [row] });
  }

  if (interaction.customId === "ticket:setRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("ticket:setRolesSelect")
        .setPlaceholder("Escolha os cargos responsáveis")
        .setMinValues(1)
        .setMaxValues(5)
    );
    return interaction.update({ content: null, embeds: ticketManageMenu(config, config.ticket.selectedPanelId).embeds, components: [row] });
  }

  if (interaction.customId === "ticket:setLogs") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("ticket:setLogsSelect")
        .setPlaceholder("Escolha o canal de logs")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: ticketManageMenu(config, config.ticket.selectedPanelId).embeds, components: [row] });
  }
  if (interaction.customId === "ticket:reserveCategory") {
    const panel = getTicketPanel(config, config.ticket.selectedPanelId);
    const embed = new EmbedBuilder()
      .setTitle("Ticket Reserva")
      .setColor(normalizeColor(panel?.color || config.menuColor))
      .setDescription([
        "Defina uma categoria secundária para os tickets.",
        "Quando a categoria principal atingir 50 canais, os próximos tickets serão criados automaticamente na categoria reserva.",
        "",
        `Categoria principal: ${panel?.categoryId ? `<#${panel.categoryId}>` : "`N/A`"}`,
        `Categoria reserva: ${panel?.reserveCategoryId ? `<#${panel.reserveCategoryId}>` : "`N/A`"}`
      ].join("\n"));
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("ticket:setReserveCategorySelect")
        .setPlaceholder("Escolha a categoria reserva")
        .setChannelTypes(ChannelType.GuildCategory)
    );
    return interaction.update({ embeds: [embed], components: [row] });
  }

  if (interaction.customId === "ticket:images") {
    return interaction.update(ticketImageMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:openTickets") {
    return interaction.update(ticketOpenListMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:renamePanel") {
    const panel = getTicketPanel(config, config.ticket.selectedPanelId);
    return interaction.showModal(modal("modal:ticketRename", "Renomear Ticket", [
      { id: "name", label: "Nome do ticket no menu", required: true, value: panel.name || "Ticket" }
    ]));
  }

  if (interaction.customId === "ticket:toggleLimit") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) panel.ticketLimit = panel.ticketLimit === "panel" ? "global" : "panel";
    });
    return interaction.update(ticketManageMenu(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:imageBanner" || interaction.customId === "ticket:imageThumbnail") {
    const field = interaction.customId === "ticket:imageBanner" ? "bannerImage" : "thumbnailImage";
    return promptTicketInput(interaction, "ticket:panelImage", `Envie a imagem para ${field === "bannerImage" ? "banner" : "thumbnail"} como anexo ou link.`, {
      field,
      returnTo: "images"
    });
  }

  if (interaction.customId === "ticket:imageRemove") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      panel.bannerImage = null;
      panel.thumbnailImage = null;
      panel.image = null;
    });
    return interaction.update(ticketImageMenu(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:previewPanel") {
    const panel = getTicketPanel(config, config.ticket.selectedPanelId);
    return interaction.reply({ embeds: [buildTicketEmbed(panel, "panel", config)], flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "ticket:toggleSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.useSelectMenu = true;
        panel.useButton = false;
      }
    });
    return interaction.update(ticketSelectMenuPanel(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:toggleButton") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.useButton = true;
        panel.useSelectMenu = false;
        panel.button = panel.button || { label: "Abrir Ticket", description: panel.description, emoji: null, color: "Success" };
      }
    });
    return interaction.update(ticketButtonMenu(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:selectAdd") {
    return promptTicketInput(interaction, "ticket:selectOption", [
      "Envie os dados da opção no chat para salvar.",
      "Linha 1: título",
      "Linha 2: descrição",
      "Linha 3: emoji ou ID"
    ].join("\n"), { mode: "add", returnTo: "selectOption" });
  }

  if (interaction.customId === "ticket:selectRemove") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel?.selectOptions?.length) {
        const removeId = panel.selectedSelectOptionId || panel.selectOptions[panel.selectOptions.length - 1].id;
        panel.selectOptions = panel.selectOptions.filter(option => option.id !== removeId);
        panel.selectedSelectOptionId = panel.selectOptions[0]?.id || null;
      }
    });
    return interaction.update(ticketSelectMenuPanel(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:selectEdit") {
    const panel = config.ticketPanels?.[config.ticket.selectedPanelId];
    const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
    if (!option) return interaction.reply({ content: "Selecione uma opção primeiro.", flags: MessageFlags.Ephemeral });
    return promptTicketInput(interaction, "ticket:selectOption", [
      "Envie os dados da opção no chat para salvar.",
      "Linha 1: título",
      "Linha 2: descrição",
      "Linha 3: emoji ou ID"
    ].join("\n"), { mode: "edit", returnTo: "selectOption" });
  }

  if (interaction.customId === "ticket:selectRoles") {
    const row = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId("ticket:selectRolesSelect")
        .setPlaceholder("Escolha cargos responsáveis desta opção")
        .setMinValues(0)
        .setMaxValues(5)
    );
    return interaction.update({ content: null, embeds: ticketSelectOptionMenu(config, config.ticketPanels?.[config.ticket.selectedPanelId]?.selectedSelectOptionId).embeds, components: [row] });
  }

  if (interaction.customId === "ticket:selectEmbed") {
    const panel = config.ticketPanels?.[config.ticket.selectedPanelId];
    const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
    if (!option) return interaction.reply({ content: "Selecione uma opção primeiro.", flags: MessageFlags.Ephemeral });
    return promptTicketInput(interaction, "ticket:selectEmbed", [
      "Envie a embed interna desta opção no chat.",
      "Linha 1: título",
      "Linha 2: cor HEX",
      "Linha 3 em diante: descrição"
    ].join("\n"), { returnTo: "selectOption" });
  }

  if (interaction.customId === "ticket:selectAdvanced") {
    const panel = config.ticketPanels?.[config.ticket.selectedPanelId];
    const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
    if (!option) return interaction.reply({ content: "Selecione uma opção primeiro.", flags: MessageFlags.Ephemeral });
    return interaction.showModal(modal("modal:ticketSelectAdvanced", "Config avançada da opção", [
      { id: "category", label: "ID categoria opcional", value: option.categoryId || "" },
      { id: "prefix", label: "Prefixo do canal", value: option.channelPrefix || "ticket" },
      { id: "staff", label: "IDs cargos staff separados por virgula", style: TextInputStyle.Paragraph, value: (option.roleIds || []).join(",") }
    ]));
  }

  if (interaction.customId === "ticket:selectRemoveCurrent") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel?.selectedSelectOptionId) return;
      panel.selectOptions = (panel.selectOptions || []).filter(option => option.id !== panel.selectedSelectOptionId);
      panel.selectedSelectOptionId = panel.selectOptions[0]?.id || null;
    });
    return interaction.update(ticketSelectMenuPanel(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:buttonDescription") {
    return promptTicketInput(interaction, "ticket:buttonField", "Envie a descrição do botão no chat para salvar.", { field: "description", returnTo: "button" });
  }

  if (interaction.customId === "ticket:buttonEmoji") {
    return promptTicketInput(interaction, "ticket:buttonField", "Envie o emoji ou ID no chat para salvar no botão.", { field: "emoji", returnTo: "button" });
  }

  if (interaction.customId === "ticket:buttonColor") {
    return promptTicketInput(interaction, "ticket:buttonField", "Envie a cor do botão no chat: Primary, Secondary, Success ou Danger.", { field: "color", returnTo: "button" });
  }

  if (interaction.customId === "ticket:buttonSave") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.useButton = true;
        panel.useSelectMenu = false;
      }
    });
    return interaction.update(ticketManageMenu(updated, updated.ticket.selectedPanelId));
  }

  if (["ticket:toggleTopic"].includes(interaction.customId)) {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.useTopic = !panel.useTopic;
        if (panel.useTopic) panel.categoryId = null;
      }
    });
    return interaction.update(ticketManageMenu(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:schedule") {
    const panel = getTicketPanel(config, config.ticket.selectedPanelId);
    return interaction.showModal(modal("modal:ticketSchedule", "Horários do ticket", [
      { id: "schedule", label: "Horário ou N/A", value: panel.schedule || "N/A" }
    ]));
  }

  if (interaction.customId === "ticket:automaticMessage") return interaction.update(ticketAutomaticMessageMenu(config, config.ticket.selectedPanelId));

  if (interaction.customId === "ticket:automaticToggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      panel.automaticMessage = { ...defaultTicketAutomaticMessage(), ...(panel.automaticMessage || {}) };
      panel.automaticMessage.enabled = panel.automaticMessage.enabled === false;
    });
    return interaction.update(ticketAutomaticMessageMenu(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:automaticReset") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) panel.automaticMessage = defaultTicketAutomaticMessage();
    });
    return interaction.update(ticketAutomaticMessageMenu(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:automaticEdit") {
    const panel = getTicketPanel(config, config.ticket.selectedPanelId);
    const automaticMessage = panel.automaticMessage || defaultTicketAutomaticMessage();
    return interaction.showModal(modal("modal:ticketAutomaticMessage", "Mensagem Automática", [
      { id: "title", label: "Título da embed", value: automaticMessage.title || "", maxLength: 256 },
      { id: "message", label: "Mensagem automática", style: TextInputStyle.Paragraph, required: false, value: automaticMessage.description || "", maxLength: 3000 },
      { id: "color", label: "Cor HEX", value: automaticMessage.color || panel.color || config.menuColor, maxLength: 20 },
      { id: "thumbnail", label: "Thumbnail URL opcional", value: automaticMessage.thumbnail || "", maxLength: 400 },
      { id: "image", label: "Imagem URL opcional", value: automaticMessage.image || "", maxLength: 400 }
    ]));
  }

  if (interaction.customId === "ticket:config" || interaction.customId === "ticket:configPanel") {
    const panel = getTicketPanel(config, config.ticket.selectedPanelId);
    return interaction.showModal(modal("modal:ticketConfig", "Configurar ticket", [
      { id: "panel", label: "ID do canal do painel", value: panel.panelChannelId || "" },
      { id: "category", label: "ID da categoria dos tickets", value: panel.categoryId || "" },
      { id: "staff", label: "ID do cargo staff", value: panel.staffRoleId || "" },
      { id: "log", label: "ID do canal de logs de ticket", value: panel.logChannelId || "" },
      { id: "openMessage", label: "Mensagem ao abrir ticket", value: panel.openMessage || "" }
    ]));
  }

  if (interaction.customId === "ticket:appearance") {
    return interaction.update(ticketEmbedOverviewMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:embedPanel") {
    return interaction.update(ticketEmbedConfigMenu(config, "panel"));
  }

  if (interaction.customId === "ticket:embedInternal") {
    return interaction.update(ticketEmbedConfigMenu(config, "internal"));
  }

  if (interaction.customId.startsWith("ticket:embedColor:")) {
    const kind = interaction.customId.split(":")[2];
    return promptTicketInput(interaction, "ticket:embedColor", "Envie a cor HEX no chat para salvar na embed.", { kind });
  }

  if (interaction.customId.startsWith("ticket:embedSave:")) {
    return interaction.update(ticketEmbedOverviewMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "ticket:deletePanel") {
    const selectedPanelId = config.ticket.selectedPanelId;
    if (!selectedPanelId || !config.ticketPanels?.[selectedPanelId]) {
      return interaction.reply({ content: "Selecione um ticket criado antes de apagar.", flags: MessageFlags.Ephemeral });
    }

    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      delete cfg.ticketPanels[selectedPanelId];
      cfg.ticket.selectedPanelId = Object.keys(cfg.ticketPanels)[0] || null;
    });

    return interaction.update(ticketManageListMenu(updated));
  }

  if (interaction.customId === "ticket:sendPanel" || interaction.customId === "salesTicket:sendPanel") return sendTicketPanel(interaction, config);
  if (/^(?:ticket|salesTicket):open(?:Button)?:/.test(interaction.customId)) return openTicket(interaction);
  if (interaction.customId === "ticket:claim" || interaction.customId === "salesTicket:claim") return claimTicket(interaction);
  if (interaction.customId === "ticket:addMember" || interaction.customId === "salesTicket:addMember") {
    const prefix = interaction.customId.startsWith("salesTicket:") ? "salesTicket" : "ticket";
    const row = new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`${prefix}:addMemberSelect`)
        .setPlaceholder("Escolha o membro para adicionar")
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.reply({ content: "Selecione o membro que será adicionado ao ticket.", components: [row], flags: MessageFlags.Ephemeral });
  }
  if (interaction.customId === "ticket:transfer" || interaction.customId === "salesTicket:transfer") {
    const prefix = interaction.customId.startsWith("salesTicket:") ? "salesTicket" : "ticket";
    const row = new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`${prefix}:transferSelect`)
        .setPlaceholder("Escolha o administrador responsável")
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.reply({ content: "Selecione o administrador que vai assumir o ticket.", components: [row], flags: MessageFlags.Ephemeral });
  }
  if (interaction.customId === "ticket:close" || interaction.customId === "salesTicket:close") {
    const isSalesTicket = interaction.customId.startsWith("salesTicket:");
    const ticket = isSalesTicket ? config.sales?.tickets?.[interaction.channel.id] : config.tickets?.[interaction.channel.id];
    if (!ticket?.open) return interaction.reply({ content: "Este canal não é um ticket aberto.", flags: MessageFlags.Ephemeral });
    if (!isTicketStaff(interaction.member, isSalesTicket ? { ...config, ticketPanels: config.sales?.ticketPanels || {}, ticket: config.sales?.ticket || {} } : config, ticket.panelId)) {
      return interaction.reply({ content: "Apenas a equipe configurada neste ticket pode fechar com relatorio.", flags: MessageFlags.Ephemeral });
    }
    return interaction.showModal(modal(isSalesTicket ? "modal:salesTicketClose" : "modal:ticketClose", "Fechar ticket", [
      { id: "reason", label: "Motivo do fechamento", style: TextInputStyle.Paragraph, required: false, value: "Resolvido", maxLength: 600 },
      { id: "diagnosis", label: "Diagnóstico técnico", style: TextInputStyle.Paragraph, required: false, maxLength: 1000 },
      { id: "solution", label: "Solução aplicada", style: TextInputStyle.Paragraph, required: false, maxLength: 1000 },
      { id: "result", label: "Resultado e validação", style: TextInputStyle.Paragraph, required: false, maxLength: 800 },
      { id: "notes", label: "Notas internas", style: TextInputStyle.Paragraph, required: false, maxLength: 800 }
    ]));
  }
  if (interaction.customId === "ticket:delete" || interaction.customId === "salesTicket:delete") return deleteTicket(interaction);
  if (interaction.customId === "ticket:reopen" || interaction.customId === "salesTicket:reopen") return reopenTicket(interaction);
  if (interaction.customId === "salesTicket:setBudget") {
    return interaction.showModal(modal("modal:salesTicketBudget", "Definir valor do orçamento", [
      { id: "amount", label: "Valor do pagamento", required: true, placeholder: "Ex: 49,90" }
    ]));
  }

  if (interaction.customId === "security:advanced") {
    const trustedUsers = (config.security?.trustedUserIds || []).join(",");
    const trustedBots = (config.security?.trustedBotIds || []).join(",");
    const dmUsers = (config.security?.incidentAlerts?.userIds || []).join(",");
    const backup = config.security?.configBackups || {};
    const security = config.security || {};
    const quarantine = security.botQuarantine || {};
    const antiMass = security.antiMassCreate || {};
    const rate = security.commandRateLimit || {};
    const incident = security.incidentAlerts || {};
    const emergency = security.emergencyMode || {};
    return interaction.showModal(modal("modal:securityAdvanced", "Segurança avançada", [
      { id: "trustedUsers", label: "IDs confiáveis (usuários, csv)", required: false, value: trustedUsers.slice(0, 4000) },
      { id: "trustedBots", label: "IDs confiáveis (bots, csv)", required: false, value: trustedBots.slice(0, 4000) },
      { id: "dmUsers", label: "DM segurança (IDs, csv)", required: false, value: dmUsers.slice(0, 4000) },
      { id: "backup", label: "Backup: on,360,20,canalId", required: true, value: `${backup.enabled !== false ? "on" : "off"},${backup.intervalMinutes || 360},${backup.keep || 20},${backup.channelId || ""}` },
      { id: "controls", label: "q,m,r,dm,e", required: true, value: `q:${quarantine.enabled !== false ? "on" : "off"}|${quarantine.minutes || 15}|${quarantine.removeDangerousRoles !== false ? "sim" : "não"};m:${antiMass.enabled !== false ? "on" : "off"}|${antiMass.limit || 3}|${antiMass.windowSeconds || 15};r:${rate.enabled !== false ? "on" : "off"}|${rate.limit || 4}|${rate.windowSeconds || 10};dm:${incident.dmOwner !== false ? "on" : "off"};e:${emergency.durationMinutes || 30}`.slice(0, 4000) }
    ]));
  }

  if (interaction.customId === "embed:config") {
    return interaction.showModal(modal("modal:embedConfig", "Editar embed", [
      { id: "title", label: "Título", value: config.embed.title },
      { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, value: config.embed.description },
      { id: "color", label: "Cor HEX", value: config.embed.color },
      { id: "image", label: "URL da imagem", value: config.embed.image || "" },
      { id: "footer", label: "Rodapé", value: config.embed.footer || "" }
    ]));
  }

  if (interaction.customId === "embed:send") {
    await interaction.channel.send({ embeds: [buildCustomEmbed(config)] });
    return interaction.update(embedMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId.startsWith("feedback:rate:")) return handleFeedbackRating(interaction);

  if (interaction.customId === "feedback:toggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.feedback.enabled = cfg.feedback.enabled === false;
    });
    return interaction.update(feedbackMenu(updated, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "feedback:setChannel") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("feedback:channel")
        .setPlaceholder("Escolha o canal de feedback")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: feedbackMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
  }

  if (interaction.customId === "feedback:setMessage") {
    return interaction.showModal(modal("modal:feedbackMessage", "Mensagem Feedback DM", [
      { id: "message", label: "Mensagem enviada na DM", style: TextInputStyle.Paragraph, required: true, value: config.feedback?.message || "", maxLength: 1000 }
    ]));
  }

  if (interaction.customId === "feedback:setFallback") {
    return interaction.showModal(modal("modal:feedbackFallback", "Mensagem Feedback Ticket", [
      { id: "message", label: "Mensagem se DM estiver fechada", style: TextInputStyle.Paragraph, required: true, value: config.feedback?.fallbackMessage || "", maxLength: 1000 }
    ]));
  }

  if (interaction.customId === "reports:toggle") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.reports.enabled = cfg.reports.enabled === false;
    });
    return interaction.update(reportsMenu(updated, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "reports:setChannel") {
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId("reports:channel")
        .setPlaceholder("Escolha o canal de relatórios")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: reportsMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
  }
}

async function handleDevButton(interaction) {
  const [, action, guildId] = interaction.customId.split(":");
  const guild = interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Servidor não encontrado no cache do bot." });
  if (!isDevUserId(interaction.user.id, guild)) return interaction.reply({ content: "Apenas dev autorizado pode usar este painel." });
  const config = getGuildConfig(guild.id);
  if (action === "close") return interaction.message.delete().catch(() => interaction.reply({ content: "Painel fechado." }));
  if (action === "refresh" || action === "home") {
    const database = await getDatabaseStatus();
    return interaction.update(buildDevPanel(guild, config, {
      database,
      requester: interaction.user,
      botUser: interaction.client.user,
      current: "inicio"
    }));
  }
  if (action === "diagnostic") return interaction.update(devViewPayload(guild, config, "diagnostic"));
  if (action === "health") return interaction.update(devViewPayload(guild, config, "health", interaction.user.id));
  if (action === "tickets") return interaction.update(devViewPayload(guild, config, "tickets"));
  if (action === "permissions") return interaction.update(devViewPayload(guild, config, "permissions"));
  if (action === "errors") return interaction.update(devViewPayload(guild, config, "errors"));
  if (action === "maintenance") return interaction.update(devViewPayload(guild, config, "maintenance", interaction.user.id));
  if (action === "ban") return interaction.update(devViewPayload(guild, config, "ban", interaction.user.id));
  if (action === "backup") return interaction.update(devViewPayload(guild, config, "backup", interaction.user.id));
  if (action === "backupSave") {
    if (!canRunDevDangerousAction(guild, interaction.user.id)) {
      return interaction.reply({ content: "Nível insuficiente para salvar backup estrutural.", flags: MessageFlags.Ephemeral });
    }
    await writeGuildStructureBackup(guild);
    return interaction.update(devViewPayload(guild, getGuildConfig(guild.id), "backup", interaction.user.id)).catch(() => null);
  }
  if (action === "backupRestore") {
    if (!canRunDevDangerousAction(guild, interaction.user.id)) {
      return interaction.reply({ content: "Nível insuficiente para restaurar backup estrutural.", flags: MessageFlags.Ephemeral });
    }
    return interaction.showModal(modal(`modal:devBackupRestore:${guild.id}`, "Restaurar Backup Estrutural", [
      { id: "guild", label: "Guild ID de origem", required: true, maxLength: 20 },
      { id: "confirm", label: "Digite RESTAURAR", required: true, maxLength: 20 }
    ]));
  }
  if (action === "fixConfig") {
    if (!canRunDevDangerousAction(guild, interaction.user.id)) {
      return interaction.reply({ content: "Nível insuficiente para auto-correção.", flags: MessageFlags.Ephemeral });
    }
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`dev:fixConfigConfirm:${guildId}`).setLabel("Confirmar auto-correção").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`dev:maintenance:${guildId}`).setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({ content: "Confirma executar a auto-correção de configurações inválidas?", components: [row], flags: MessageFlags.Ephemeral });
  }
  if (action === "fixConfigConfirm") {
    if (!canRunDevDangerousAction(guild, interaction.user.id)) {
      return interaction.reply({ content: "Nível insuficiente para auto-correção.", flags: MessageFlags.Ephemeral });
    }
    const result = applyConfigAutofix(guild, config);
    return interaction.reply({ content: `Auto-correção aplicada.\n${result.lines.join("\n")}`, flags: MessageFlags.Ephemeral });
  }
  if (action === "maintenanceToggle") {
    if (!canRunDevDangerousAction(guild, interaction.user.id)) {
      return interaction.reply({ content: "Nível insuficiente para manutenção.", flags: MessageFlags.Ephemeral });
    }
    const updated = saveGuildConfig(guild.id, cfg => {
      cfg.dev = cfg.dev || {};
      const current = cfg.dev.maintenance || { enabled: false };
      cfg.dev.maintenance = {
        enabled: !current.enabled,
        reason: current.enabled ? "Desativado manualmente no painel dev." : "Ativado manualmente no painel dev.",
        updatedAt: Date.now(),
        updatedBy: interaction.user.id
      };
    });
    return interaction.update(devViewPayload(guild, updated, "maintenance", interaction.user.id));
  }
  if (action === "config") return interaction.update(devViewPayload(guild, config, "config"));
  if (action === "editConfig") {
    return interaction.showModal(modal(`modal:devConfig:${guild.id}`, "Configurações Dev", [
      { id: "prefix", label: "Prefixo", value: config.prefix || "!", maxLength: 5 },
      { id: "language", label: "Idioma", value: config.language || "pt-br", maxLength: 10 },
      { id: "color", label: "Cor HEX padrão", value: config.menuColor || "#2B6CFF", maxLength: 20 },
      { id: "reports", label: "ID canal relatórios", value: config.reports?.channelId || "", required: false, maxLength: 25 },
      { id: "feedback", label: "ID canal feedback", value: config.feedback?.channelId || "", required: false, maxLength: 25 }
    ]));
  }
  if (action === "export") return interaction.reply({ content: "Config sanitizada do servidor.", files: [sanitizedConfigAttachment(config)] });
}

async function handleDevSelect(interaction) {
  const [, action, guildId] = interaction.customId.split(":");
  const guild = interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Servidor não encontrado no cache do bot." });
  if (!isDevUserId(interaction.user.id, guild)) return interaction.reply({ content: "Apenas dev autorizado pode usar este painel." });
  const config = getGuildConfig(guild.id);
  if (action === "banTarget") {
    if (!canRunDevDangerousAction(guild, interaction.user.id)) {
      return interaction.reply({ content: "Nível insuficiente para banir membros.", flags: MessageFlags.Ephemeral });
    }
    const targetId = interaction.values?.[0];
    if (!targetId) return interaction.reply({ content: "Selecione um usuário válido.", flags: MessageFlags.Ephemeral });
    return interaction.showModal(modal(`modal:devBan:${guild.id}:${targetId}`, "Banir membro", [
      { id: "reason", label: "Motivo do banimento", style: TextInputStyle.Paragraph, required: false, value: "Sem motivo informado.", maxLength: 500 }
    ]));
  }
  const value = interaction.values?.[0] || "inicio";
  const selectedAction = action === "navigate" ? value : action;
    if (selectedAction === "inicio") {
      const database = await getDatabaseStatus();
      return interaction.update(buildDevPanel(guild, config, {
        database,
        requester: interaction.user,
        botUser: interaction.client.user,
        current: "inicio"
      }));
    }
    if (selectedAction === "backup") return interaction.update(devViewPayload(guild, config, "backup", interaction.user.id));
    if (selectedAction === "export") return interaction.reply({ content: "Config sanitizada do servidor.", files: [sanitizedConfigAttachment(config)] });
    return interaction.update(devViewPayload(guild, config, selectedAction, interaction.user.id));
  }

async function handleDevConfigModal(interaction) {
  const [, , guildId] = interaction.customId.split(":");
  const guild = interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Servidor não encontrado no cache do bot." });
  if (!isDevUserId(interaction.user.id, guild)) return interaction.reply({ content: "Apenas dev autorizado pode usar este painel." });

  const prefix = interaction.fields.getTextInputValue("prefix").trim();
  const language = interaction.fields.getTextInputValue("language").trim();
  const color = interaction.fields.getTextInputValue("color").trim();
  const reports = interaction.fields.getTextInputValue("reports").trim();
  const feedback = interaction.fields.getTextInputValue("feedback").trim();
  const updated = saveGuildConfig(guild.id, cfg => {
    if (prefix) cfg.prefix = prefix.slice(0, 5);
    if (language) cfg.language = language.slice(0, 10);
    cfg.menuColor = normalizeColor(color, cfg.menuColor || "#2B6CFF");
    cfg.reports = cfg.reports || {};
    cfg.feedback = cfg.feedback || {};
    cfg.reports.channelId = /^\d{17,20}$/.test(reports) ? reports : null;
    cfg.feedback.channelId = /^\d{17,20}$/.test(feedback) ? feedback : null;
  });

  return interaction.update(devViewPayload(guild, updated, "config"));
}

async function handleDevBackupRestoreModal(interaction) {
  const [, , guildId] = interaction.customId.split(":");
  const guild = interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Servidor não encontrado no cache do bot.", flags: MessageFlags.Ephemeral }).catch(() => null);
  if (!isDevUserId(interaction.user.id, guild)) return interaction.reply({ content: "Apenas dev autorizado pode usar este painel.", flags: MessageFlags.Ephemeral }).catch(() => null);
  if (!canRunDevDangerousAction(guild, interaction.user.id)) {
    return interaction.reply({ content: "Nível insuficiente para restaurar backup estrutural.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const sourceGuildId = parseUserId(interaction.fields.getTextInputValue("guild"));
  const confirm = interaction.fields.getTextInputValue("confirm").trim().toUpperCase();
  if (!sourceGuildId) {
    return interaction.reply({ content: "Informe um Guild ID válido.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }
  if (confirm !== "RESTAURAR") {
    return interaction.reply({ content: "Confirmação inválida. Digite exatamente `RESTAURAR`.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  const result = await restoreGuildStructureBackup(guild, sourceGuildId).catch(error => ({ ok: false, reason: error.message }));
  if (!result.ok) {
    return interaction.editReply(`Falha na restauração: ${result.reason}`).catch(() => null);
  }

  const summary = result.summary || {};
  const lines = [
    "Restauração concluída.",
    `Cargos recriados: **${summary.rolesCreated || 0}**`,
    `Canais recriados: **${summary.channelsCreated || 0}**`,
    `Emojis recriados: **${summary.emojisCreated || 0}**`,
    `Canais ignorados: **${summary.skippedChannels || 0}**`,
    `Cargos ignorados: **${summary.skippedRoles || 0}**`
  ];
  if (summary.errors?.length) {
    lines.push("");
    lines.push(`Avisos: **${summary.errors.length}**`);
  }

  await interaction.editReply(lines.join("\n")).catch(() => null);
  return interaction.message.edit(devViewPayload(guild, getGuildConfig(guild.id), "backup", interaction.user.id)).catch(() => null);
}

async function handleDevBanModal(interaction) {
  const [, , guildId, targetId] = interaction.customId.split(":");
  const guild = interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Servidor não encontrado no cache do bot.", flags: MessageFlags.Ephemeral }).catch(() => null);
  if (!isDevUserId(interaction.user.id, guild)) return interaction.reply({ content: "Apenas dev autorizado pode usar este painel.", flags: MessageFlags.Ephemeral }).catch(() => null);
  if (!canRunDevDangerousAction(guild, interaction.user.id)) {
    return interaction.reply({ content: "Nível insuficiente para banir membros.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }
  if (!guild.members.me?.permissions?.has(PermissionsBitField.Flags.BanMembers)) {
    return interaction.reply({ content: "O bot não tem permissão para banir membros neste servidor.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }
  if (targetId === interaction.user.id) {
    return interaction.reply({ content: "Você não pode se banir.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }
  if (targetId === guild.ownerId) {
    return interaction.reply({ content: "Não posso banir o dono do servidor.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const targetUser = await interaction.client.users.fetch(targetId).catch(() => null);
  if (!targetUser) {
    return interaction.reply({ content: "Não encontrei esse usuário para banir.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const member = await guild.members.fetch(targetId).catch(() => null);
  if (member && !member.bannable) {
    return interaction.reply({ content: "Não consigo banir este usuário (cargo/permissão).", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const reason = interaction.fields.getTextInputValue("reason").trim();
  const banReason = reason || `Banido por ${interaction.user.tag}`;
  const banned = await guild.members.ban(targetId, { reason: banReason }).then(() => true).catch(() => false);
  if (!banned) {
    return interaction.reply({ content: "Não consegui executar o banimento. Verifique se o bot tem permissão e se o alvo é banível.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  await sendLog(guild, "ban", userLogEmbed("Banimento executado", interaction.user, [
    `Alvo: <@${targetId}>`,
    `Descrição: ${reason ? `\`${reason.slice(0, 500)}\`` : "`Não informada`"}`
  ], guild.client.user?.accentColor || 0xff4d4f));

  return interaction.reply({
    content: `Banimento enviado para o bot em ${guild.name} contra <@${targetId}>.`,
    flags: MessageFlags.Ephemeral
  }).catch(() => null);
}

function devViewPayload(guild, config, action, requesterId = null) {
  const embeds = {
    diagnostic: [buildDevDiagnostic(guild, config)],
    health: [buildDevHealth(guild, config)],
    tickets: [buildDevTickets(guild, config)],
    permissions: [buildDevPermissions(guild, config)],
    ban: [buildDevBan(guild, config)],
    backup: [buildDevBackup(guild, config)],
    errors: [buildDevErrors(config)],
    maintenance: [buildDevMaintenance(guild, config, requesterId || guild.ownerId)],
    config: [buildDevConfig(guild, config)]
  }[action] || [buildDevDiagnostic(guild, config)];

  return {
    embeds,
    components: devPanelViewComponents(guild.id, action)
  };
}

function devPanelViewComponents(guildId, current) {
  const select = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`dev:navigate:${guildId}`)
      .setPlaceholder("Navegar no painel dev")
        .addOptions(
          { label: "Início", value: "inicio", default: current === "inicio" },
          { label: "Diagnóstico", value: "diagnostic", default: current === "diagnostic" },
          { label: "Saúde em tempo real", value: "health", default: current === "health" },
          { label: "Tickets", value: "tickets", default: current === "tickets" },
          { label: "Permissões", value: "permissions", default: current === "permissions" },
          { label: "Banimento", value: "ban", default: current === "ban" },
          { label: "Restaurar Servidor", value: "backup", default: current === "backup" },
          { label: "?ltimos Erros", value: "errors", default: current === "errors" },
          { label: "Manutenção", value: "maintenance", default: current === "maintenance" },
          { label: "Configurações", value: "config", default: current === "config" },
          { label: "Exportar Config", value: "export", default: current === "export" }
        )
  );
  if (current === "ban") {
    const actions = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`dev:refresh:${guildId}`).setLabel("Início").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`dev:ban:${guildId}`).setLabel("Atualizar").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`dev:maintenanceToggle:${guildId}`).setLabel("Manutenção").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`dev:close:${guildId}`).setLabel("Apagar Painel").setStyle(ButtonStyle.Danger)
    );
    const selectTarget = new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`dev:banTarget:${guildId}`)
        .setPlaceholder("Escolha o membro para banir")
        .setMinValues(1)
        .setMaxValues(1)
    );
    return [select, actions, selectTarget];
  }
  if (current === "backup") {
    const actions = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`dev:refresh:${guildId}`).setLabel("Início").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`dev:backupSave:${guildId}`).setLabel("Salvar Backup").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`dev:backupRestore:${guildId}`).setLabel("Restaurar Servidor").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`dev:close:${guildId}`).setLabel("Apagar Painel").setStyle(ButtonStyle.Danger)
    );
    return [select, actions];
  }
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`dev:refresh:${guildId}`).setLabel("Início").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`dev:maintenanceToggle:${guildId}`).setLabel("Ativar/Desativar Manutenção").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`dev:fixConfig:${guildId}`).setLabel("Auto-corrigir").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`dev:editConfig:${guildId}`).setLabel("Editar Config").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`dev:backup:${guildId}`).setLabel("Restaurar Servidor").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`dev:export:${guildId}`).setLabel("Exportar Config").setStyle(ButtonStyle.Success),
  );
  const moderation = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`dev:ban:${guildId}`).setLabel("Banir Membro").setStyle(ButtonStyle.Danger)
  );
  const closeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`dev:close:${guildId}`).setLabel("Apagar Painel").setStyle(ButtonStyle.Danger)
  );
  return [select, actions, moderation, closeRow];
}

function isDevUserId(userId, guild) {
  return DEV_USER_IDS.has(userId);
}

async function handleProfileBioModal(interaction) {
  const [, , , guildId, targetId, sourceChannelId, sourceMessageId] = interaction.customId.split(":");
  const bio = interaction.fields.getTextInputValue("bio").trim().slice(0, 300);
  const savedProfile = await saveProfileBio(guildId, targetId, bio);

  const guild = interaction.guild || interaction.client.guilds.cache.get(guildId);
  const channel = guild?.channels.cache.get(sourceChannelId || interaction.channelId);
  if (guild && channel?.isTextBased?.() && sourceMessageId) {
    const member = await guild.members.fetch(targetId).catch(() => null);
    const refreshed = await buildProfileCard(guild, member, getGuildConfig(guildId), interaction.user.id, savedProfile);
    const original = await channel.messages.fetch(sourceMessageId).catch(() => null);
    if (original && refreshed) {
      await original.edit(refreshed).catch(() => null);
    }
  }

  return interaction.reply({ content: "Sua bio foi atualizada e o perfil foi recarregado.", flags: MessageFlags.Ephemeral }).catch(() => null);
}

async function handleCommunityProfileBadgeCreateModal(interaction) {
  const guildId = interaction.customId.split(":").pop();
  const guild = interaction.guild || interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Não encontrei o servidor para criar a badge.", flags: MessageFlags.Ephemeral }).catch(() => null);

  const name = interaction.fields.getTextInputValue("name").trim().slice(0, 32);
  const emojiRaw = interaction.fields.getTextInputValue("emoji").trim().slice(0, 100);
  if (!name || !emojiRaw) {
    return interaction.reply({ content: "Informe nome e emoji para a badge.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const emojiData = parseBadgeEmoji(emojiRaw);
  const createdBadge = {
    id: makeBadgeId(name),
    name,
    emoji: emojiData.type === "unicode" ? emojiData.value : "",
    emojiUrl: emojiData.type === "custom" ? emojiData.url : ""
  };

  saveGuildConfig(guild.id, cfg => {
    ensureCommunityConfig(cfg);
    cfg.community.profileBadges = cfg.community.profileBadges || { enabled: false, definitions: [] };
    cfg.community.profileBadges.assignments = cfg.community.profileBadges.assignments || {};
    const definitions = Array.isArray(cfg.community.profileBadges.definitions) ? cfg.community.profileBadges.definitions : [];
    const filtered = definitions.filter(def => String(def.id || "").trim() !== createdBadge.id);
    filtered.push(createdBadge);
    cfg.community.profileBadges.definitions = filtered.slice(-50);
    cfg.community.profileBadges.assignments[createdBadge.id] = cfg.community.profileBadges.assignments[createdBadge.id] || [];
  });
  await refreshCommunityProfileBadgePanel(interaction.client, guild.id);

  return interaction.reply({
    content: `Badge **${name}** criada com sucesso. ID: \`${createdBadge.id}\`.`,
    flags: MessageFlags.Ephemeral
  }).catch(() => null);
}

async function handleCommunityProfileBadgeAssignModal(interaction) {
  const guildId = interaction.customId.split(":").pop();
  const guild = interaction.guild || interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Não encontrei o servidor para atribuir a badge.", flags: MessageFlags.Ephemeral }).catch(() => null);

  const userId = parseUserId(interaction.fields.getTextInputValue("user"));
  const badgeId = makeBadgeId(interaction.fields.getTextInputValue("badge"));
  if (!userId || !badgeId) {
    return interaction.reply({ content: "Informe um usuário válido e o ID da badge.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const config = getGuildConfig(guild.id);
  const definitions = Array.isArray(config.community?.profileBadges?.definitions) ? config.community.profileBadges.definitions : [];
  const definition = definitions.find(def => String(def.id || "").trim() === badgeId);
  if (!definition) {
    return interaction.reply({ content: "Não encontrei essa badge. Verifique o ID exibido no painel.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const currentProfile = await getProfileEntry(guild.id, userId).catch(() => ({}));
  const nextBadgeIds = [...new Set([...(Array.isArray(currentProfile?.badgeIds) ? currentProfile.badgeIds : []), badgeId])];
  await saveProfileBadges(guild.id, userId, nextBadgeIds).catch(() => null);
  saveGuildConfig(guild.id, cfg => {
    ensureCommunityConfig(cfg);
    cfg.community.profileBadges.assignments = cfg.community.profileBadges.assignments || {};
    const holders = new Set(cfg.community.profileBadges.assignments[badgeId] || []);
    holders.add(userId);
    cfg.community.profileBadges.assignments[badgeId] = [...holders];
  });
  await refreshCommunityProfileBadgePanel(interaction.client, guild.id);

  return interaction.reply({ content: `Badge **${definition.name || definition.id}** atribuída para <@${userId}>.`, flags: MessageFlags.Ephemeral }).catch(() => null);
}

async function handleCommunityProfileBadgeRemoveModal(interaction) {
  const guildId = interaction.customId.split(":").pop();
  const guild = interaction.guild || interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Não encontrei o servidor para remover a badge.", flags: MessageFlags.Ephemeral }).catch(() => null);

  const userId = parseUserId(interaction.fields.getTextInputValue("user"));
  const badgeId = makeBadgeId(interaction.fields.getTextInputValue("badge"));
  if (!userId || !badgeId) {
    return interaction.reply({ content: "Informe um usuário válido e o ID da badge.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const currentProfile = await getProfileEntry(guild.id, userId).catch(() => ({}));
  const nextBadgeIds = (Array.isArray(currentProfile?.badgeIds) ? currentProfile.badgeIds : [])
    .filter(id => String(id || "").trim() !== badgeId);
  await saveProfileBadges(guild.id, userId, nextBadgeIds).catch(() => null);
  saveGuildConfig(guild.id, cfg => {
    ensureCommunityConfig(cfg);
    cfg.community.profileBadges.assignments = cfg.community.profileBadges.assignments || {};
    const holders = new Set(cfg.community.profileBadges.assignments[badgeId] || []);
    holders.delete(userId);
    cfg.community.profileBadges.assignments[badgeId] = [...holders];
  });
  await refreshCommunityProfileBadgePanel(interaction.client, guild.id);

  return interaction.reply({ content: `Badge removida de <@${userId}>.`, flags: MessageFlags.Ephemeral }).catch(() => null);
}

async function refreshCommunityProfileBadgePanel(client, guildId) {
  const config = getGuildConfig(guildId);
  const panel = config.community?.profileBadges || {};
  const channelId = panel.panelChannelId;
  const messageId = panel.panelMessageId;
  if (!channelId || !messageId) return false;

  const guild = client.guilds.cache.get(guildId);
  const channel = guild?.channels?.cache?.get(channelId);
  if (!channel?.isTextBased?.()) return false;
  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) return false;

  const payload = communitySectionMenu(config, "profile_badges", null, client.user);
  await message.edit(payload).catch(() => null);
  return true;
}

async function handleFeedbackRating(interaction) {
  const [, , guildId, ticketChannelId, rating] = interaction.customId.split(":");
  const config = getGuildConfig(guildId);
  const ticket = config.tickets?.[ticketChannelId] || config.sales?.tickets?.[ticketChannelId];
  if (ticket?.feedbackSubmitted) {
    return interaction.reply({ content: "Você já enviou seu feedback para este atendimento.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }
  return interaction.showModal(modal(`modal:feedback:${guildId}:${ticketChannelId}:${rating}`, "Feedback do atendimento", [
    { id: "comment", label: "Comentário sobre o atendimento", style: TextInputStyle.Paragraph, required: false, maxLength: 500 },
    { id: "suggestion", label: "Sugestão de melhoria", style: TextInputStyle.Paragraph, required: false, maxLength: 500 }
  ]));
}

async function handleFeedbackModal(interaction) {
  const [, , guildId, ticketChannelId, rating] = interaction.customId.split(":");
  const guild = interaction.client.guilds.cache.get(guildId);
  if (!guild) return interaction.reply({ content: "Não encontrei o servidor desse atendimento.", flags: MessageFlags.Ephemeral }).catch(() => null);

  const config = getGuildConfig(guild.id);
  const ticket = config.tickets?.[ticketChannelId] || config.sales?.tickets?.[ticketChannelId];
  if (ticket?.feedbackSubmitted) {
    return interaction.reply({ content: "Você já enviou seu feedback para este atendimento.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }
  if (ticket?.ownerId && ticket.ownerId !== interaction.user.id) {
    return interaction.reply({ content: "Apenas quem abriu o ticket pode responder este feedback.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const feedbackConfig = ticket?.type === "sales" ? config.sales?.feedback : config.feedback;
  const channel = feedbackConfig?.channelId ? guild.channels.cache.get(feedbackConfig.channelId) : null;
  if (!channel?.isTextBased?.()) {
    return interaction.reply({ content: "Feedback recebido, mas o canal de feedback ainda não foi configurado.", flags: MessageFlags.Ephemeral }).catch(() => null);
  }

  const comment = interaction.fields.getTextInputValue("comment").trim();
  const suggestion = interaction.fields.getTextInputValue("suggestion").trim();
  const stars = "\u2b50".repeat(Math.max(1, Math.min(5, Number(rating) || 1)));
  const ticketChannel = guild.channels.cache.get(ticketChannelId);
  const embed = new EmbedBuilder()
    .setTitle("Feedback de Atendimento")
    .setColor(normalizeColor(config.menuColor))
    .setAuthor({ name: interaction.user.tag, iconURL: interaction.user.displayAvatarURL({ size: 128 }) })
    .setDescription([
      `Usuário: ${interaction.user}`,
      `Nota: **${stars} (${rating}/5)**`,
      `Ticket: ${ticketChannel ? `${ticketChannel}` : `\`${ticketChannelId}\``}`,
      "",
      "**Comentário**",
      comment || "`Não informado`",
      "",
      "**Sugestão de melhoria**",
      suggestion || "`Não informado`"
    ].join("\n"))
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(() => null);
  saveGuildConfig(guild.id, cfg => {
    const ticket = cfg.tickets?.[ticketChannelId] || cfg.sales?.tickets?.[ticketChannelId];
    if (!ticket) return;
    ticket.feedbackSubmitted = true;
    ticket.feedbackRating = Number(rating) || null;
    ticket.feedbackSubmittedBy = interaction.user.id;
    ticket.feedbackSubmittedAt = Date.now();
  });
  return interaction.reply({ content: "Obrigado pelo feedback. Sua avaliação foi enviada para a equipe.", flags: MessageFlags.Ephemeral }).catch(() => null);
}

async function handleSelect(interaction) {
  const config = getGuildConfig(interaction.guild.id);

  if (interaction.customId.startsWith("profile:image:preset:")) {
    const picked = getProfileImagePresetByValue(interaction.values[0]);
    if (!picked) return interaction.reply({ content: "Preset inválido.", flags: MessageFlags.Ephemeral });
    const [, , , guildId, targetId] = interaction.customId.split(":");
    if (interaction.user.id !== targetId) {
      return interaction.reply({ content: "Apenas quem abriu o editor pode alterar este perfil.", flags: MessageFlags.Ephemeral });
    }
    await interaction.deferUpdate().catch(() => null);
    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle("Editor de imagem do perfil")
          .setColor(normalizeColor(config.community?.profileColor || "#8A1F1F"))
          .setDescription("Aplicando preset selecionado... aguarde um instante.")
      ],
      components: []
    }).catch(() => null);
    const slot = picked.slot === "rightPanel" ? "right" : "bg";
    await setProfileImageSlot(interaction.guild.id, targetId, slot, picked.preset.url);
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    const payload = await buildProfileImageEditor(interaction.guild, member, config, interaction.user.id).catch(() => null);
    if (!payload) {
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle("Editor de imagem do perfil")
            .setColor(normalizeColor(config.community?.profileColor || "#8A1F1F"))
            .setDescription("Não consegui atualizar o editor agora. Tente novamente em instantes.")
        ],
        components: []
      }).catch(() => null);
      return interaction.followUp({ content: "Não consegui atualizar o editor agora.", flags: MessageFlags.Ephemeral }).catch(() => null);
    }
    return interaction.editReply(payload).catch(() => null);
  }

  if (interaction.customId.startsWith("dev:changelog:channelSelect:")) {
    if (!isDevUserId(interaction.user.id, interaction.guild)) {
      return interaction.reply({ content: "Apenas dev autorizado pode usar este comando.", flags: MessageFlags.Ephemeral });
    }
    const ownerId = interaction.customId.split(":")[3];
    if (interaction.user.id !== ownerId) {
      return interaction.reply({ content: "Somente quem chamou o comando pode enviar este changelog.", flags: MessageFlags.Ephemeral });
    }
    const session = getEmbedSession(interaction.guild.id, ownerId);
    if (!session) return interaction.reply({ content: "Sessão de changelog expirada. Use o comando novamente.", flags: MessageFlags.Ephemeral });
    const channelId = interaction.values[0];
    const channel = interaction.guild.channels.cache.get(channelId);
    if (!channel?.isTextBased?.()) return interaction.reply({ content: "Canal inválido para envio.", flags: MessageFlags.Ephemeral });
    const changelogEmbed = buildSessionEmbed(session)
      .setAuthor({
        name: `Publicado por ${interaction.user.username}`,
        iconURL: interaction.user.displayAvatarURL({ size: 256 })
      })
      .setThumbnail(interaction.user.displayAvatarURL({ size: 256 }));
    await channel.send({ embeds: [changelogEmbed], components: buildSessionComponents(session) }).catch(() => null);
    return interaction.update({ content: `Changelog enviado em ${channel}.`, components: [] });
  }

  if (interaction.customId === "menu:navigate") {
    const area = interaction.values[0];
    if (area === "inicio") return interaction.update(mainMenu(config, interaction.user, interaction.client.user));
    if (area === "personalizar") return interaction.update(customizeMenu(config, interaction.user, interaction.client.user));
    if (area === "servidor") return interaction.update(serverMenu(config, interaction.user, interaction.client.user));
    if (area === "comunidade") return interaction.update(communityMenu(config, interaction.user, interaction.client.user));
    if (area === "seguranca") return interaction.update(securityMenu(config, interaction.user, interaction.client.user));
    if (area === "ticket") return interaction.update(ticketMenu(config, interaction.user, interaction.client.user));
    if (area === "feedback") return interaction.update(feedbackMenu(config, interaction.user, interaction.client.user));
    if (area === "sales") return interaction.update(salesMenu(config, interaction.user, interaction.client.user));
    if (area === "reports") return interaction.update(reportsMenu(config, interaction.user, interaction.client.user));
    if (area === "embed") return interaction.update(embedMenu(config, interaction.user, interaction.client.user));
    if (area === "log") return interaction.update(logMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "botcall:setChannel") {
    const channelId = interaction.values[0];
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.call24h.channelId = channelId;
      cfg.call24h.connected = false;
      cfg.call24h.connectedAt = null;
    });
    return interaction.update(callPanel(interaction.guild, updated));
  }

  if (/^(?:ticket|salesTicket):open(?:Button)?:/.test(interaction.customId)) {
    return openTicket(interaction);
  }

  if (interaction.customId === "ticket:addMemberSelect" || interaction.customId === "salesTicket:addMemberSelect") {
    return addTicketMember(interaction, interaction.values[0]);
  }

  if (interaction.customId === "ticket:transferSelect" || interaction.customId === "salesTicket:transferSelect") {
    return transferTicket(interaction, interaction.values[0]);
  }

  if (interaction.customId === "custom:select" || interaction.customId === "custom:open") {
    const config = getGuildConfig(interaction.guild.id);
    const option = interaction.values[0];
    if (option === "inicio") return interaction.update(mainMenu(config, interaction.user, interaction.client.user));
    if (option === "bot") {
      return interaction.showModal(modal("modal:bot", "Personalizar bot", [
        { id: "name", label: "Nome do bot", value: interaction.client.user.username },
        { id: "avatar", label: "URL do icon/avatar" },
        { id: "banner", label: "URL do banner" }
      ]));
    }
    if (option === "prefix") {
      return interaction.showModal(modal("modal:prefix", "Alterar prefixo", [
        { id: "prefix", label: "Novo prefixo", required: true, value: config.prefix }
      ]));
    }
    if (option === "menuColor" || option === "defaultEmbed") {
      return interaction.showModal(modal("modal:menuColor", "Cor Menu", [
        { id: "color", label: "Cor HEX", required: true, value: config.menuColor || "#2B6CFF" }
      ]));
    }
    if (option === "language") {
      return interaction.showModal(modal("modal:language", "Alterar idioma", [
        { id: "language", label: "Idioma", required: true, value: config.language || "pt-br" }
      ]));
    }
    if (option === "nickname") {
      return interaction.showModal(modal("modal:nickname", "Alterar nickname", [
        { id: "name", label: "Novo nickname/nome", required: true, value: interaction.client.user.username }
      ]));
    }
    if (option === "iconFile") {
      setUploadSession(interaction.guild.id, interaction.user.id, "avatar");
      return interaction.reply({ content: "Envie uma imagem anexada neste canal em até 5 minutos para virar o ícone do bot.", flags: MessageFlags.Ephemeral });
    }
    if (option === "bannerFile") {
      setUploadSession(interaction.guild.id, interaction.user.id, "banner");
      return interaction.reply({ content: "Envie uma imagem anexada neste canal em até 5 minutos para virar o banner do bot.", flags: MessageFlags.Ephemeral });
    }
  }

  if (interaction.customId === "server:open") {
    const section = interaction.values[0];
    if (section === "inicio") return interaction.update(mainMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
    if (section === "home") return interaction.update(serverMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
    return interaction.update(serverSectionMenu(getGuildConfig(interaction.guild.id), section));
  }

  if (interaction.customId === "community:open") {
    const section = interaction.values[0];
    if (section === "inicio") return interaction.update(mainMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
    if (section === "home") return interaction.update(communityMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
    if (section === "profile_badges") {
      saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.profileBadges = cfg.community.profileBadges || { enabled: false, definitions: [], assignments: {} };
        cfg.community.profileBadges.panelChannelId = interaction.channelId;
        cfg.community.profileBadges.panelMessageId = interaction.message?.id || null;
      });
    }
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), section, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "community:ranks:open") {
    const section = interaction.values[0];
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), section, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "community:register:logChannelSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.logChannelId = interaction.values[0] || null;
    });
    const view = updated.community?.register?.mode === "auto" ? "register_auto" : "register_manual";
    return interaction.update(communitySectionMenu(updated, view)).catch(() => interaction.reply({ content: "Canal de logs definido.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:memberCounter:channelSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.memberCounter.channelId = interaction.values[0] || null;
    });
    await interaction.deferUpdate().catch(() => null);
    await syncCommunityMemberCounter(interaction.guild);
    await interaction.message?.edit?.(communitySectionMenu(updated, "memberCounter", interaction.user, interaction.client.user)).catch(() => null);
    await interaction.followUp({ content: "Canal do contador definido.", flags: MessageFlags.Ephemeral }).catch(() => null);
    return;
  }

  if (interaction.customId === "community:register:channelSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.channelId = interaction.values[0] || null;
    });
    return interaction.update(communitySectionMenu(updated, "register_auto", interaction.user, interaction.client.user)).catch(() => interaction.reply({ content: "Canal de registro definido.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:suggestion:channelSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.suggestion.channelId = interaction.values[0] || null;
    });
    const channel = updated.community?.suggestion?.channelId;
    return interaction.update({ content: `Canais atualizados:\nAdicionados: ${channel ? `<#${channel}>` : "Nenhum"}\nRemovidos: Nenhum`, components: [] })
      .catch(() => interaction.reply({ content: "Canal de sugestão definido.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:settings:rolesSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.settings.roleTimes = interaction.values.map(roleId => ({ roleId, secondsRequired: 3600 }));
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_settings")).catch(() => interaction.reply({ content: "Cargos configurados.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:settings:categoriesSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.settings.categories = interaction.values;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_call")).catch(() => interaction.reply({ content: "Categorias/canais configurados para contagem de call.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:call:channelsSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.call.rankChannelId = interaction.values[0] || null;
      cfg.community.ranks.call.rankMessageId = null;
    });
    const rankChannelId = updated.community?.ranks?.call?.rankChannelId;
    const rankChannel = rankChannelId ? interaction.guild.channels.cache.get(rankChannelId) : null;
    if (rankChannel?.isTextBased?.()) {
      const lines = buildTopLines(updated.community?.ranks?.call?.users || {}, "seconds");
      const sent = await rankChannel.send({ embeds: [buildCallRankingEmbed(interaction.guild, updated, lines)] }).catch(() => null);
      if (sent) {
        saveGuildConfig(interaction.guild.id, cfg => {
          ensureCommunityConfig(cfg);
          cfg.community.ranks.call.rankMessageId = sent.id;
        });
      }
    }
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_call")).catch(() => interaction.reply({ content: "Canal da Rank Embed configurado.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:call:rolesSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.settings.roleTimes = interaction.values.map(roleId => ({ roleId, secondsRequired: 3600 }));
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_call")).catch(() => interaction.reply({ content: "Cargos de rank call configurados.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:call:top1Select") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.call.topRoleId = interaction.values[0] || null;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_call")).catch(() => interaction.reply({ content: "Cargo Top1 configurado.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:chat:channelsSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.chat.channelIds = interaction.values;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_chat")).catch(() => interaction.reply({ content: "Canais de contagem configurados.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:chat:logSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.chat.logChannelId = interaction.values[0] || null;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_chat")).catch(() => interaction.reply({ content: "Canal de logs configurado.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:user:logSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.userPanel.logChannelId = interaction.values[0] || null;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_userpanel")).catch(() => interaction.reply({ content: "Canal de logs configurado.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:ranks:levelup:channelSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.levelUp.channelId = interaction.values[0] || null;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "ranks_levelup")).catch(() => interaction.reply({ content: "Canal de nível configurado.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:register:addRoleSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      const set = new Set(cfg.community.register.registrarRoleIds || []);
      for (const id of interaction.values) set.add(id);
      cfg.community.register.registrarRoleIds = Array.from(set).slice(0, 20);
    });
    return interaction.update(communitySectionMenu(updated, "register_manual", interaction.user, interaction.client.user)).catch(() => interaction.reply({ content: "Cargos de registrador adicionados.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:register:removeRoleSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      const remove = new Set(interaction.values);
      cfg.community.register.registrarRoleIds = (cfg.community.register.registrarRoleIds || []).filter(id => !remove.has(id));
    });
    return interaction.update(communitySectionMenu(updated, "register_manual", interaction.user, interaction.client.user)).catch(() => interaction.reply({ content: "Cargos de registrador removidos.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:register:leaderSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.leaderRoleId = interaction.values[0] || null;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "register_manual", interaction.user, interaction.client.user)).catch(() => interaction.reply({ content: "Cargo líder definido.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:staff:allowedRolesSelect") {
    saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.staffScore.allowedRoleIds = interaction.values.slice(0, 5);
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "staffScore")).catch(() => interaction.reply({ content: "Cargos permitidos definidos.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId.startsWith("community:register:pageSelect:")) {
    const pageKey = interaction.customId.split(":")[3];
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.manual = cfg.community.register.manual || { command: "xregistrar | xreg", pages: defaultRegisterPages() };
      cfg.community.register.auto = cfg.community.register.auto || { pages: defaultRegisterPages(), embed: defaultRegisterEmbed(cfg.menuColor) };
      const target = cfg.community.register.mode === "auto" ? cfg.community.register.auto.pages : cfg.community.register.manual.pages;
      target[pageKey] = interaction.values.slice(0, 4);
    });
    return interaction.update(communitySectionMenu(updated, "register_pages", interaction.user, interaction.client.user)).catch(() => interaction.reply({ content: `${registerPageLabel(pageKey)} configurada.`, flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:whitelist:approvedRoleSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.whitelist.approvedRoleId = interaction.values[0] || null;
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "whitelist")).catch(() => interaction.reply({ content: "Cargo aprovado definido com sucesso.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:whitelist:addRoleSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      const current = new Set(cfg.community.whitelist.staffRoleIds || []);
      for (const id of interaction.values) current.add(id);
      cfg.community.whitelist.staffRoleIds = Array.from(current).slice(0, 20);
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "whitelist")).catch(() => interaction.reply({ content: "Cargos responsáveis adicionados.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:whitelist:removeRoleSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      const remove = new Set(interaction.values);
      cfg.community.whitelist.staffRoleIds = (cfg.community.whitelist.staffRoleIds || []).filter(id => !remove.has(id));
    });
    return interaction.update(communitySectionMenu(getGuildConfig(interaction.guild.id), "whitelist")).catch(() => interaction.reply({ content: "Cargos responsáveis removidos.", flags: MessageFlags.Ephemeral }));
  }

  if (interaction.customId === "community:whitelist:embed:add") {
    const value = interaction.values[0];
    if (value === "reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.whitelist.embed = {
          color: cfg.menuColor || "#2B6CFF",
          items: []
        };
      });
      return interaction.update(communitySectionMenu(updated, "whitelist_embed"));
    }
    if (value === "remove") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        const itemId = cfg.community.whitelist.selectedEmbedItemId;
        const data = cfg.community.whitelist.embed || {};
        if (!itemId || !Array.isArray(data.items)) return;
        data.items = data.items.filter(item => item.id !== itemId);
        cfg.community.whitelist.selectedEmbedItemId = null;
      });
      return interaction.update(communitySectionMenu(updated, "whitelist_embed"));
    }
    if (value === "separator") {
      return interaction.showModal(modal("modal:community:whitelist:embed:separator:new", "Adicionar separador", [
        { id: "type", label: "Tipo: linha ou espaço", required: true, value: "linha" }
      ]));
    }
    if (value === "text") {
      return interaction.showModal(modal("modal:community:whitelist:embed:text:new", "Adicionar texto / seção", [
        { id: "title", label: "Título", required: true },
        { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, required: true }
      ]));
    }
  }

  if (interaction.customId === "community:whitelist:embed:edit") {
    const itemId = interaction.values[0];
    if (itemId === "none") return interaction.reply({ content: "Nenhum item criado.", flags: MessageFlags.Ephemeral });
    const cfg = getGuildConfig(interaction.guild.id);
    const items = normalizeWhitelistEmbedItems(cfg.community?.whitelist?.embed?.items || []);
    const item = items.find(entry => entry.id === itemId);
    if (!item) return interaction.reply({ content: "Item não encontrado.", flags: MessageFlags.Ephemeral });
    saveGuildConfig(interaction.guild.id, view => {
      ensureCommunityConfig(view);
      view.community.whitelist.selectedEmbedItemId = itemId;
    });
    if (item.type === "separator") {
      return interaction.showModal(modal(`modal:community:whitelist:embed:separator:${itemId}`, "Editar separador", [
        { id: "type", label: "Tipo: linha, espaço ou remover", required: true, value: item.line ? "linha" : "espaço" }
      ]));
    }
    return interaction.showModal(modal(`modal:community:whitelist:embed:text:${itemId}`, "Editar texto / seção", [
      { id: "title", label: "Título", required: true, value: item.title || "" },
      { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, required: true, value: item.description || "" }
    ]));
  }

  if (interaction.customId === "security:open") {
    const value = interaction.values[0];
    if (value === "inicio") return interaction.update(mainMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
    return interaction.update(securityOptionMenu(getGuildConfig(interaction.guild.id), value, interaction.client.user));
  }

  if (interaction.customId === "sales:open") {
    const value = interaction.values[0];
    if (value === "inicio") return interaction.update(mainMenu(config, interaction.user, interaction.client.user));
    if (value === "pix") return interaction.update(salesPixMenu(config));
    if (value === "createProduct") return interaction.update(salesProductCreateMenu(config));
    if (value === "manageProduct") {
      if (!Object.keys(config.sales?.products || {}).length) return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
      return interaction.update(salesProductListMenu(config));
    }
    if (value === "ticketCreate") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("salesTicket:createChannel")
          .setPlaceholder("Escolha o canal do painel de venda")
          .setChannelTypes(ChannelType.GuildText)
      );
      return interaction.update({ content: null, embeds: salesTicketMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
    }
    if (value === "ticketManage") {
      if (!Object.keys(config.sales?.ticketPanels || {}).length) return interaction.reply({ content: "Nenhum ticket de venda criado ainda.", flags: MessageFlags.Ephemeral });
      return interaction.update(salesTicketManageListMenu(config));
    }
    if (value === "salesFeedback") return interaction.update(salesFeedbackMenu(config, interaction.user, interaction.client.user));
    if (value === "salesReports") return interaction.update(salesReportsMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "salesTicket:open") {
    const value = interaction.values[0];
    if (value === "inicio") return interaction.update(mainMenu(config, interaction.user, interaction.client.user));
    if (value === "create") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("salesTicket:createChannel")
          .setPlaceholder("Escolha o canal do painel de venda")
          .setChannelTypes(ChannelType.GuildText)
      );
      return interaction.update({ content: null, embeds: salesTicketMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
    }
    if (value === "manage") {
      if (!Object.keys(config.sales?.ticketPanels || {}).length) return interaction.reply({ content: "Nenhum ticket de venda criado ainda.", flags: MessageFlags.Ephemeral });
      return interaction.update(salesTicketManageListMenu(config));
    }
  }

  if (interaction.customId === "ticket:open") {
    const value = interaction.values[0];
    const config = getGuildConfig(interaction.guild.id);
    if (value === "inicio") return interaction.update(mainMenu(config, interaction.user, interaction.client.user));
    if (value === "create") {
      const row = new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId("ticket:createChannel")
          .setPlaceholder("Escolha o canal do painel")
          .setChannelTypes(ChannelType.GuildText)
      );
      return interaction.update({ content: null, embeds: ticketMenu(config, interaction.user, interaction.client.user).embeds, components: [row] });
    }
    if (value === "manage") {
      if (!Object.keys(config.ticketPanels || {}).length) return interaction.reply({ content: "Nenhum ticket criado ainda.", flags: MessageFlags.Ephemeral });
      return interaction.update(ticketManageListMenu(config));
    }
  }

  if (interaction.customId === "embed:open") {
    const config = getGuildConfig(interaction.guild.id);
    const value = interaction.values[0];
    if (value === "inicio") return interaction.update(mainMenu(config, interaction.user, interaction.client.user));
    if (value === "config") {
      return interaction.showModal(modal("modal:embedConfig", "Editar embed", [
        { id: "title", label: "Título", value: config.embed.title },
        { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, value: config.embed.description },
        { id: "color", label: "Cor HEX", value: config.embed.color },
        { id: "image", label: "URL da imagem", value: config.embed.image || "" },
        { id: "footer", label: "Rodapé", value: config.embed.footer || "" }
      ]));
    }
    if (value === "send") {
      const sent = await interaction.channel.send({ embeds: [buildCustomEmbed(config)] });
      saveEmbedMessageSnapshot(interaction.guild.id, config.embed, {
        channelId: sent.channelId,
        messageId: sent.id
      });
      return interaction.update(embedMenu(config, interaction.user, interaction.client.user));
    }
    if (value === "builder") {
      const session = createNewEmbedSession(interaction.guild.id, interaction.user.id, interaction.channelId);
      Object.assign(session, {
        title: config.embed.title,
        description: config.embed.description,
        color: config.embed.color,
        image: config.embed.image,
        thumbnail: config.embed.thumbnail,
        footer: config.embed.footer,
        author: config.embed.author,
        fields: config.embed.fields || []
      });
      return interaction.update(embedBuilderPanel(session, interaction.user.id));
    }
    if (value === "saveTemplate") {
      return interaction.showModal(modal("modal:embedTemplateSave", "Salvar template", [
        { id: "name", label: "Nome do template", required: true }
      ]));
    }
    if (value === "loadTemplate") {
      return interaction.showModal(modal("modal:embedTemplateLoad", "Carregar template", [
        { id: "name", label: "Nome do template", required: true }
      ]));
    }
    if (value === "clear") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        cfg.embed = {
          ...cfg.embed,
          title: "Nox Tweaks",
          description: "Configure esta embed pelo menu.",
          color: cfg.menuColor || "#2B6CFF",
          image: null,
          thumbnail: null,
          footer: "Nox Tweaks",
          author: null,
          fields: []
        };
      });
      return interaction.update(embedMenu(updated, interaction.user, interaction.client.user));
    }
  }

  if (interaction.customId.startsWith("embedbuilder:select:")) {
    const ownerId = interaction.customId.split(":")[2];
    if (interaction.user.id !== ownerId && !hasMenuAccess(interaction.member)) {
      return interaction.reply({ content: "Apenas quem abriu o editor ou alguém com acesso ao menu pode usar isso.", flags: MessageFlags.Ephemeral });
    }

    const session = getEmbedSession(interaction.guild.id, ownerId);
    if (!session) return interaction.reply({ content: "Sessão de embed expirada. Use o comando novamente.", flags: MessageFlags.Ephemeral });

    const value = interaction.values[0];
    if (["content", "images", "extras", "buttons", "fields", "back"].includes(value)) {
      return interaction.update(embedBuilderPanel(session, ownerId, value === "back" ? "main" : value));
    }

    if (value === "clear") {
      const updated = updateEmbedSession(interaction.guild.id, ownerId, current => {
        current.image = null;
        current.thumbnail = null;
        current.footer = null;
        current.author = null;
        current.fields = [];
        current.buttons = [];
      });
      return interaction.update(embedBuilderPanel(updated, ownerId));
    }

    if (value === "clearExtras") {
      const updated = updateEmbedSession(interaction.guild.id, ownerId, current => {
        current.footer = null;
        current.author = null;
      });
      return interaction.update(embedBuilderPanel(updated, ownerId, "extras"));
    }

    if (value === "send") {
      const channel = interaction.guild.channels.cache.get(session.channelId);
      if (!channel?.isTextBased()) return interaction.reply({ content: "Canal da embed não encontrado.", flags: MessageFlags.Ephemeral });
      await channel.send({ embeds: [buildSessionEmbed(session)], components: buildSessionComponents(session) });
      return interaction.update(embedBuilderPanel(session, ownerId));
    }

    if (value === "title") {
      return interaction.showModal(modal(`modal:embedBuilder:title:${ownerId}`, "Definir Título", [
        { id: "value", label: "Título", required: false, value: session.title || "" }
      ]));
    }
    if (value === "description") {
      return interaction.showModal(modal(`modal:embedBuilder:description:${ownerId}`, "Definir Descrição", [
        { id: "value", label: "Descrição", style: TextInputStyle.Paragraph, required: true, value: session.description || "" }
      ]));
    }
    if (value === "color") {
      return interaction.showModal(modal(`modal:embedBuilder:color:${ownerId}`, "Definir Cor", [
        { id: "value", label: "Cor HEX", required: true, value: session.color || "#2B6CFF" }
      ]));
    }
    if (value === "footer") {
      return interaction.showModal(modal(`modal:embedBuilder:footer:${ownerId}`, "Definir Footer", [
        { id: "value", label: "Footer", value: session.footer || "" }
      ]));
    }
    if (value === "author") {
      return interaction.showModal(modal(`modal:embedBuilder:author:${ownerId}`, "Definir Author", [
        { id: "value", label: "Author", value: session.author || "" }
      ]));
    }
    if (value === "thumbnail" || value === "image") {
      setUploadSession(interaction.guild.id, interaction.user.id, value === "image" ? "embedImage" : "embedThumbnail", { page: "images" });
      return interaction.reply({ content: `Envie ${value === "image" ? "a imagem principal" : "a thumbnail"} como anexo ou cole um link direto.`, flags: MessageFlags.Ephemeral });
    }
    if (value === "buttonAdd") {
      return interaction.showModal(modal(`modal:embedBuilder:button:${ownerId}`, "Adicionar Botão", [
        { id: "label", label: "Texto do botão", required: true },
        { id: "url", label: "URL do botão", required: true }
      ]));
    }
    if (value === "buttonClear") {
      const updated = updateEmbedSession(interaction.guild.id, ownerId, current => { current.buttons = []; });
      return interaction.update(embedBuilderPanel(updated, ownerId, "buttons"));
    }
    if (value === "fieldAdd") {
      return interaction.showModal(modal(`modal:embedBuilder:field:${ownerId}`, "Adicionar Field", [
        { id: "name", label: "Nome", required: true },
        { id: "value", label: "Valor", style: TextInputStyle.Paragraph, required: true },
        { id: "inline", label: "Inline? sim ou não", value: "não" }
      ]));
    }
    if (value === "fieldClear") {
      const updated = updateEmbedSession(interaction.guild.id, ownerId, current => { current.fields = []; });
      return interaction.update(embedBuilderPanel(updated, ownerId, "fields"));
    }
  }

  if (interaction.customId === "log:open") {
    const value = interaction.values[0];
    if (value === "inicio") return interaction.update(mainMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(`log:channel:${value}`)
        .setPlaceholder("Escolha o canal de log")
        .setChannelTypes(ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: logMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user).embeds, components: [row] });
  }

  if (interaction.customId === "feedback:channel") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.feedback.channelId = interaction.values[0];
    });
    return interaction.update({ content: null, ...feedbackMenu(updated, interaction.user, interaction.client.user) });
  }

  if (interaction.customId === "reports:channel") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.reports.channelId = interaction.values[0];
    });
    return interaction.update({ content: null, ...reportsMenu(updated, interaction.user, interaction.client.user) });
  }

  if (interaction.customId === "salesFeedback:channel") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.feedback.channelId = interaction.values[0];
    });
    return interaction.update({ content: null, ...salesFeedbackMenu(updated, interaction.user, interaction.client.user) });
  }

  if (interaction.customId === "salesReports:channel") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.reports.channelId = interaction.values[0];
    });
    return interaction.update({ content: null, ...salesReportsMenu(updated, interaction.user, interaction.client.user) });
  }

  if (interaction.customId === "server:welcomeChannelSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.channelId = interaction.values[0];
    });
    return interaction.update({ content: null, ...serverSectionMenu(updated, "welcome") });
  }

  if (interaction.customId === "server:cleanupTargetSelect") {
    const targets = interaction.values
      .map(id => {
        const channel = interaction.guild.channels.cache.get(id);
        if (!channel) return null;
        return {
          id,
          type: channel.type === ChannelType.GuildCategory
            ? "category"
            : (channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice)
              ? "voice"
              : "channel"
        };
      })
      .filter(Boolean);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.messageCleanup.targets = targets;
      cfg.messageCleanup.enabled = targets.length > 0 ? cfg.messageCleanup.enabled : false;
    });
    return interaction.update({ content: null, ...serverSectionMenu(updated, "messagecleanup") });
  }

  if (interaction.customId.startsWith("server:autoroleSelect:")) {
    const type = interaction.customId.split(":")[2];
    const key = type === "bot" ? "botRoleId" : type === "booster" ? "boosterRoleId" : "roleId";
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.autoRole[key] = interaction.values[0];
      if (type === "bot") cfg.autoRole.includeBots = true;
    });
    return interaction.update({ content: null, ...serverSectionMenu(updated, "autorole") });
  }

  if (interaction.customId === "sales:rolesSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.managerRoleIds = interaction.values;
    });
    return interaction.update({ content: null, ...salesPixMenu(updated) });
  }

  if (interaction.customId === "sales:channelField") {
    const field = interaction.values[0];
    const isCategory = field === "saleCategoryId";
    const row = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId(`sales:channelSelect:${field}`)
        .setPlaceholder(isCategory ? "Escolha a categoria de venda" : "Escolha o canal")
        .setChannelTypes(isCategory ? ChannelType.GuildCategory : ChannelType.GuildText)
    );
    return interaction.update({ content: null, embeds: salesChannelsMenu(config).embeds, components: [row] });
  }

  if (interaction.customId.startsWith("sales:channelSelect:")) {
    const field = interaction.customId.split(":")[2];
    const allowed = new Set(["approvalsChannelId", "pendingChannelId", "saleCategoryId"]);
    if (!allowed.has(field)) return interaction.reply({ content: "Campo inválido.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.channels[field] = interaction.values[0];
    });
    return interaction.update({ content: null, ...salesChannelsMenu(updated) });
  }

  if (interaction.customId === "sales:productSelect") {
    const productId = interaction.values[0];
    if (productId === "none") return interaction.reply({ content: "Cadastre um Produto primeiro", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.selectedProductId = productId;
    });
    return interaction.update(salesProductManageMenu(updated, productId));
  }

  if (interaction.customId === "sales:productPanelSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (product) {
        product.salePanelId = interaction.values[0];
        product.saleOptionId = null;
        ensureUniqueSalesProductLink(cfg);
      }
    });
    return interaction.update({ content: null, ...salesProductManageMenu(updated, updated.sales.selectedProductId) });
  }

  if (interaction.customId === "sales:productOptionSelect") {
    const optionId = interaction.values[0];
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (product) {
        product.saleOptionId = optionId === "panel" ? null : optionId;
        ensureUniqueSalesProductLink(cfg);
      }
    });
    return interaction.update({ content: null, ...salesProductManageMenu(updated, updated.sales.selectedProductId) });
  }

  if (interaction.customId.startsWith("sales:logsSelect:")) {
    const field = interaction.customId.split(":")[2];
    const allowed = new Set(["openCategoryId", "closedCategoryId", "logChannelId"]);
    if (!allowed.has(field)) return interaction.reply({ content: "Campo inválido.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (!product) return;
      product.saleLogs = defaultProductSaleLogs(product.saleLogs);
      product.saleLogs[field] = interaction.values[0];
    });
    return interaction.update({ content: null, ...salesLogsMenu(updated) });
  }

  if (interaction.customId === "ticket:selectPanel") {
    const selectedPanelId = interaction.values[0];
    if (selectedPanelId === "none") {
      return interaction.reply({ content: "Nenhum ticket criado ainda.", flags: MessageFlags.Ephemeral });
    }

    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.ticket.selectedPanelId = selectedPanelId;
    });

    return interaction.update(ticketManageMenu(updated, selectedPanelId));
  }

  if (interaction.customId === "salesTicket:selectPanel") {
    const selectedPanelId = interaction.values[0];
    if (selectedPanelId === "none") {
      return interaction.reply({ content: "Nenhum ticket de venda criado ainda.", flags: MessageFlags.Ephemeral });
    }
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      view.ticket.selectedPanelId = selectedPanelId;
    });
    return interaction.update(salesTicketManageMenu(updated, selectedPanelId));
  }

  if (interaction.customId === "salesTicket:setCategorySelect") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) {
        panel.categoryId = interaction.values[0];
        panel.useTopic = false;
      }
    });
    return interaction.update({ content: null, ...salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId) });
  }

  if (interaction.customId === "salesTicket:setRolesSelect") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) {
        panel.staffRoleIds = interaction.values;
        panel.staffRoleId = interaction.values[0];
      }
    });
    return interaction.update({ content: null, ...salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId) });
  }

  if (interaction.customId === "salesTicket:setLogsSelect") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) panel.logChannelId = interaction.values[0];
    });
    return interaction.update({ content: null, ...salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId) });
  }

  if (interaction.customId === "salesTicket:setReserveCategorySelect") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) panel.reserveCategoryId = interaction.values[0] || null;
    });
    return interaction.update({ content: null, ...salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId) });
  }

  if (interaction.customId === "salesTicket:setPaymentRoleSelect") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) panel.paymentRoleId = interaction.values[0] || null;
    });
    return interaction.update({ content: null, ...salesTicketManageMenu(updated, updated.sales.ticket.selectedPanelId) });
  }

  if (interaction.customId === "salesTicket:selectOptionOpen") {
    const optionId = interaction.values[0];
    if (optionId === "none") return interaction.reply({ content: "Nenhuma opção criada ainda.", flags: MessageFlags.Ephemeral });
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) panel.selectedSelectOptionId = optionId;
    });
    return interaction.update(salesTicketSelectOptionMenu(updated, optionId));
  }

  if (interaction.customId === "salesTicket:selectRolesSelect") {
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
      if (option) option.roleIds = interaction.values;
    });
    const optionId = updated.sales?.ticketPanels?.[updated.sales.ticket.selectedPanelId]?.selectedSelectOptionId;
    return interaction.update({ content: null, ...salesTicketSelectOptionMenu(updated, optionId) });
  }

  if (interaction.customId === "ticket:selectOptionOpen") {
    const optionId = interaction.values[0];
    if (optionId === "none") return interaction.reply({ content: "Nenhuma opção criada ainda.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) panel.selectedSelectOptionId = optionId;
    });
    return interaction.update(ticketSelectOptionMenu(updated, optionId));
  }

  if (interaction.customId.startsWith("ticket:embedAdd:")) {
    const kind = interaction.customId.split(":")[2];
    const value = interaction.values[0];
    if (value === "remove") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
        if (!panel) return;
        const key = kind === "internal" ? "internalEmbed" : "panelEmbed";
        const itemId = panel.selectedEmbedItems?.[kind];
        if (!itemId || !panel[key]?.items?.length) return;
        panel[key].items = panel[key].items.filter(item => item.id !== itemId);
        panel.selectedEmbedItems = panel.selectedEmbedItems || {};
        panel.selectedEmbedItems[kind] = null;
      });
      return interaction.update(ticketEmbedConfigMenu(updated, kind));
    }
    if (value === "reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
        if (!panel) return;
        const key = kind === "internal" ? "internalEmbed" : "panelEmbed";
        panel[key] = { color: panel.color || "#2B6CFF", items: [] };
      });
      return interaction.update(ticketEmbedConfigMenu(updated, kind));
    }
    if (value === "separator") {
      return interaction.showModal(modal(`modal:ticketEmbedSeparator:${kind}:new`, "Adicionar Separador", [
        { id: "type", label: "Tipo: linha ou espaço", required: true, value: "linha" },
        { id: "spacing", label: "Espaçamento: pequeno ou grande", required: true, value: "pequeno" }
      ]));
    }
    if (value === "text") {
      return interaction.showModal(modal(`modal:ticketEmbedText:${kind}:new`, "Adicionar Texto / Seção", [
        { id: "title", label: "Título", required: true },
        { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, required: true },
        { id: "thumbnail", label: "Thumbnail URL opcional" }
      ]));
    }
    if (value === "gallery") {
      return interaction.showModal(modal(`modal:ticketEmbedGallery:${kind}:new`, "Adicionar Galeria", [
        { id: "images", label: "Links das imagens (um por linha)", style: TextInputStyle.Paragraph, required: false, placeholder: "https://exemplo.com/imagem1.png\nhttps://exemplo.com/imagem2.png" }
      ]));
    }
  }

  if (interaction.customId.startsWith("ticket:embedEdit:")) {
    const kind = interaction.customId.split(":")[2];
    const itemId = interaction.values[0];
    if (itemId === "none") return interaction.reply({ content: "Nenhum item criado ainda.", flags: MessageFlags.Ephemeral });
    saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      panel.selectedEmbedItems = panel.selectedEmbedItems || {};
      panel.selectedEmbedItems[kind] = itemId;
    });
    const panel = config.ticketPanels?.[config.ticket.selectedPanelId];
    const key = kind === "internal" ? "internalEmbed" : "panelEmbed";
    const data = panel?.[key];
    const items = normalizeTicketEmbedItems(data?.items || []);
    const item = items.find(entry => entry.id === itemId);
    if (!item) return interaction.reply({ content: "Item não encontrado.", flags: MessageFlags.Ephemeral });
    if (item.type === "gallery") {
      return interaction.showModal(modal(`modal:ticketEmbedGallery:${kind}:${itemId}`, "Editar Galeria", [
        { id: "images", label: "Links das imagens (um por linha)", style: TextInputStyle.Paragraph, required: false, value: (item.images || []).join("\n") }
      ]));
    }
    if (item.type === "separator") {
      return interaction.showModal(modal(`modal:ticketEmbedSeparator:${kind}:${itemId}`, "Editar Separador", [
        { id: "type", label: "Tipo: linha, espaço ou remover", required: true, value: item.line ? "linha" : "espaço" },
        { id: "spacing", label: "Espaçamento: pequeno ou grande", required: true, value: item.size || "pequeno" }
      ]));
    }
    return interaction.showModal(modal(`modal:ticketEmbedText:${kind}:${itemId}`, "Editar Texto / Seção", [
      { id: "title", label: "Título", required: true, value: item.title || "" },
      { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, required: true, value: item.description || "" },
      { id: "thumbnail", label: "Thumbnail URL opcional", value: item.thumbnail || "" }
    ]));
  }

  if (interaction.customId === "ticket:createChannel") {
    const panelChannelId = interaction.values[0];
    const panelId = `panel_${Date.now()}`;
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.ticketPanels[panelId] = {
        name: `Ticket ${Object.keys(cfg.ticketPanels).length + 1}`,
        categoryId: null,
        reserveCategoryId: null,
        panelChannelId,
        staffRoleId: null,
        staffRoleIds: [],
        logChannelId: null,
        title: "Suporte Nox Tweaks",
        description: "Clique no botão abaixo para abrir um ticket.",
        color: "#2B6CFF",
        image: null,
        bannerImage: null,
        thumbnailImage: null,
        openMessage: "Descreva seu problema e aguarde a equipe.",
        automaticMessage: defaultTicketAutomaticMessage(),
        useTopic: false,
        useButton: true,
        useSelectMenu: false,
        ticketLimit: "global",
        button: {
          label: "Abrir Ticket",
          description: "Uma descrição boladona sobre o ticket.",
          emoji: null,
          color: "Success"
        },
        selectOptions: [],
        selectedSelectOptionId: null,
        schedule: null
      };
      cfg.ticket.selectedPanelId = panelId;
    });
    return interaction.update({ content: null, ...ticketManageMenu(config, panelId) });
  }

  if (interaction.customId === "community:register:embed:add") {
    const value = interaction.values[0];
    if (value === "reset") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        cfg.community.register.auto = cfg.community.register.auto || { pages: defaultRegisterPages(), embed: defaultRegisterEmbed(cfg.menuColor) };
        cfg.community.register.auto.embed = defaultRegisterEmbed(cfg.menuColor);
      });
      return interaction.update(communitySectionMenu(updated, "register_embed", interaction.user, interaction.client.user));
    }
    if (value === "remove") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        const itemId = cfg.community.register.selectedEmbedItemId;
        const items = cfg.community.register.auto?.embed?.items || [];
        cfg.community.register.auto.embed.items = items.filter(item => item.id !== itemId);
      });
      return interaction.update(communitySectionMenu(updated, "register_embed", interaction.user, interaction.client.user));
    }
    if (value === "text") {
      return interaction.showModal(modal("modal:community:register:embed:text:new", "Adicionar texto / seção", [
        { id: "title", label: "Título", required: true },
        { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, required: true }
      ]));
    }
    if (value === "separator") {
      return interaction.showModal(modal("modal:community:register:embed:separator:new", "Adicionar separador", [
        { id: "type", label: "Tipo: linha ou espaço", required: true, value: "linha" }
      ]));
    }
  }

  if (interaction.customId === "community:register:embed:edit") {
    const itemId = interaction.values[0];
    if (itemId === "none") return interaction.reply({ content: "Nenhum item criado.", flags: MessageFlags.Ephemeral });
    if (itemId === "__delete_selected__") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        ensureCommunityConfig(cfg);
        const selectedId = cfg.community?.register?.selectedEmbedItemId;
        const items = cfg.community?.register?.auto?.embed?.items || [];
        if (!selectedId) return;
        cfg.community.register.auto.embed.items = items.filter(item => item.id !== selectedId);
        cfg.community.register.selectedEmbedItemId = null;
      });
      return interaction.update(communitySectionMenu(updated, "register_embed", interaction.user, interaction.client.user));
    }
    const cfg = getGuildConfig(interaction.guild.id);
    const items = normalizeWhitelistEmbedItems(cfg.community?.register?.auto?.embed?.items || []);
    const item = items.find(entry => entry.id === itemId);
    if (!item) return interaction.reply({ content: "Item não encontrado.", flags: MessageFlags.Ephemeral });
    saveGuildConfig(interaction.guild.id, view => { view.community.register.selectedEmbedItemId = itemId; });
    if (item.type === "separator") {
      return interaction.showModal(modal(`modal:community:register:embed:separator:${itemId}`, "Editar separador", [
        { id: "type", label: "Tipo: linha, espaço ou remover", required: true, value: item.line ? "linha" : "espaço" }
      ]));
    }
    return interaction.showModal(modal(`modal:community:register:embed:text:${itemId}`, "Editar texto / seção", [
      { id: "title", label: "Título", required: true, value: item.title || "" },
      { id: "description", label: "Descrição", style: TextInputStyle.Paragraph, required: true, value: item.description || "" }
    ]));
  }

  if (interaction.customId === "salesTicket:createChannel") {
    const panelChannelId = interaction.values[0];
    const panelId = `sales_panel_${Date.now()}`;
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.ticketPanels = cfg.sales.ticketPanels || {};
      cfg.sales.ticket = cfg.sales.ticket || {};
      cfg.sales.ticketPanels[panelId] = defaultSalesTicketPanel(Object.keys(cfg.sales.ticketPanels).length + 1, panelChannelId);
      cfg.sales.ticket.selectedPanelId = panelId;
    });
    return interaction.update({ content: null, ...salesTicketManageMenu(config, panelId) });
  }

  if (interaction.customId.startsWith("log:channel:")) {
    const key = interaction.customId.split(":")[2];
    const channelId = interaction.values[0];
    if (key === "all") {
      const updated = saveGuildConfig(interaction.guild.id, cfg => {
        for (const logKey of Object.keys(cfg.logs || {})) cfg.logs[logKey] = channelId;
      });
      return interaction.update({ content: null, ...logMenu(updated, interaction.user, interaction.client.user) });
    }
    const groupMap = {
      ban: ["ban", "unban", "kick"],
      roleCreate: ["roleCreate", "roleDelete", "roleUpdate", "roleAdd", "roleRemove"],
      channelCreate: ["channelCreate", "channelDelete", "channelUpdate"],
      muteText: ["muteText", "muteVoice"],
      antiBot: ["antiBot"],
      memberJoin: ["memberJoin"],
      memberLeave: ["memberLeave"],
      messageDelete: ["messageDelete", "messageUpdate"],
      voiceTraffic: ["voiceTraffic"],
      booster: ["booster"]
    };
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      for (const logKey of groupMap[key] || [key]) cfg.logs[logKey] = channelId;
    });
    return interaction.update({ content: null, ...logMenu(updated, interaction.user, interaction.client.user) });
  }

  if (interaction.customId === "ticket:setCategorySelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.categoryId = interaction.values[0];
        panel.useTopic = false;
      }
    });
    return interaction.update({ content: null, ...ticketManageMenu(updated, updated.ticket.selectedPanelId) });
  }

  if (interaction.customId === "ticket:setReserveCategorySelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) panel.reserveCategoryId = interaction.values[0] || null;
    });
    return interaction.update({ content: null, ...ticketManageMenu(updated, updated.ticket.selectedPanelId) });
  }

  if (interaction.customId === "ticket:setRolesSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.staffRoleIds = interaction.values;
        panel.staffRoleId = interaction.values[0];
      }
    });
    return interaction.update({ content: null, ...ticketManageMenu(updated, updated.ticket.selectedPanelId) });
  }

  if (interaction.customId === "ticket:selectRolesSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
      if (option) option.roleIds = interaction.values;
    });
    const optionId = updated.ticketPanels?.[updated.ticket.selectedPanelId]?.selectedSelectOptionId;
    return interaction.update({ content: null, ...ticketSelectOptionMenu(updated, optionId) });
  }

  if (interaction.customId === "ticket:setLogsSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) panel.logChannelId = interaction.values[0];
    });
    return interaction.update({ content: null, ...ticketManageMenu(updated, updated.ticket.selectedPanelId) });
  }

  if (interaction.customId === "security:toggle") {
    const key = interaction.values[0];
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security[key] = !cfg.security[key];
    });
    await interaction.update(securityMenu(updated, interaction.user, interaction.client.user));
    return sendLog(interaction.guild, "security", userLogEmbed("Segurança atualizada", interaction.member || interaction.user, [
      `Proteção: \`${key}\``,
      `Status: **${updated.security[key] ? "on" : "off"}**`
    ], updated.menuColor));
  }

  if (interaction.customId.startsWith("security:setLogChannelSelect:")) {
    const key = interaction.customId.split(":")[3] || "enabled";
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.logs = cfg.logs || {};
      cfg.logs.security = interaction.values[0] || null;
    });
    await sendLog(interaction.guild, "security", userLogEmbed("Canal de log de segurança atualizado", interaction.member || interaction.user, [
      `Novo canal: ${updated.logs.security ? `<#${updated.logs.security}>` : "`não configurado`"}`
    ], updated.menuColor));
    return interaction.update({ content: null, ...securityOptionMenu(updated, key, interaction.client.user) });
  }

  if (interaction.customId === "security:blockedMessages:logsSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.blockMessages = cfg.security.blockMessages || defaultBlockedMessagesConfig();
      cfg.security.blockMessages.logChannelId = interaction.values[0] || null;
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "blockedMessages", interaction.client.user) });
  }

  if (interaction.customId === "security:blockedMessages:addChannelsSelect" || interaction.customId === "security:blockedMessages:removeChannelsSelect") {
    const isAdd = interaction.customId.includes("add");
    const picked = new Set(interaction.values);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.blockMessages = cfg.security.blockMessages || defaultBlockedMessagesConfig();
      cfg.security.blockMessages.allowedChannelIds = Array.isArray(cfg.security.blockMessages.allowedChannelIds) ? cfg.security.blockMessages.allowedChannelIds : [];
      if (isAdd) {
        for (const id of interaction.values) {
          const channel = interaction.guild.channels.cache.get(id);
          if (!channel) continue;
          const type = channel.type === ChannelType.GuildCategory ? "category" : "channel";
          const exists = cfg.security.blockMessages.allowedChannelIds.some(entry => entry.id === id && entry.type === type);
          if (!exists) cfg.security.blockMessages.allowedChannelIds.push({ id, type });
        }
      } else {
        cfg.security.blockMessages.allowedChannelIds = cfg.security.blockMessages.allowedChannelIds.filter(entry => !picked.has(entry.id));
      }
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "blockedMessages", interaction.client.user) });
  }

  if (interaction.customId === "security:blockedMessages:addRolesSelect" || interaction.customId === "security:blockedMessages:removeRolesSelect") {
    const isAdd = interaction.customId.includes("add");
    const picked = new Set(interaction.values);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.blockMessages = cfg.security.blockMessages || defaultBlockedMessagesConfig();
      const current = new Set(cfg.security.blockMessages.allowedRoleIds || []);
      if (isAdd) {
        for (const id of interaction.values) current.add(id);
      } else {
        for (const id of interaction.values) current.delete(id);
      }
      cfg.security.blockMessages.allowedRoleIds = Array.from(current).slice(0, 100);
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "blockedMessages", interaction.client.user) });
  }

  if (interaction.customId === "security:inviteCleanup:logsSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.inviteCleanup = cfg.security.inviteCleanup || defaultInviteCleanupConfig();
      cfg.security.inviteCleanup.logChannelId = interaction.values[0] || null;
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "inviteCleanup", interaction.client.user) });
  }

  if (interaction.customId === "security:inviteCleanup:rolesSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.inviteCleanup = cfg.security.inviteCleanup || defaultInviteCleanupConfig();
      cfg.security.inviteCleanup.allowedRoleIds = interaction.values.slice(0, 10);
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "inviteCleanup", interaction.client.user) });
  }

  if (interaction.customId === "security:backup:setLogsSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.configBackups = cfg.security.configBackups || {};
      cfg.security.configBackups.channelId = interaction.values[0] || null;
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "backupRestoreAuto", interaction.client.user) });
  }

  if (interaction.customId === "security:backup:setRolesSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.configBackups = cfg.security.configBackups || {};
      cfg.security.configBackups.allowedRoleIds = interaction.values.slice(0, 10);
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "backupRestoreAuto", interaction.client.user) });
  }

  if (interaction.customId === "security:antiban:setProtectedRolesSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.antiBanConfig = cfg.security.antiBanConfig || { protectedRoleIds: [], allowedExecutorRoleIds: [] };
      cfg.security.antiBanConfig.protectedRoleIds = interaction.values.slice(0, 10);
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "antiBan", interaction.client.user) });
  }

  if (interaction.customId === "security:antiban:setAllowedRolesSelect") {
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.antiBanConfig = cfg.security.antiBanConfig || { protectedRoleIds: [], allowedExecutorRoleIds: [] };
      cfg.security.antiBanConfig.allowedExecutorRoleIds = interaction.values.slice(0, 10);
    });
    return interaction.update({ content: null, ...securityOptionMenu(updated, "antiBan", interaction.client.user) });
  }

  if (interaction.customId === "server:logs") {
    return interaction.showModal(modal(`modal:log:${interaction.values[0]}`, "Configurar log", [
      { id: "channel", label: "ID do canal de log", required: true }
    ]));
  }
}

async function handleModal(interaction) {
  if (interaction.customId === "modal:ticketClose" || interaction.customId === "modal:salesTicketClose") {
    const reason = interaction.fields.getTextInputValue("reason").trim() || "Sem motivo informado.";
    const reportFields = {
      diagnosis: interaction.fields.getTextInputValue("diagnosis").trim(),
      solution: interaction.fields.getTextInputValue("solution").trim(),
      result: interaction.fields.getTextInputValue("result").trim(),
      notes: interaction.fields.getTextInputValue("notes").trim()
    };
    return closeTicket(interaction, reason, reportFields, interaction.customId === "modal:salesTicketClose" ? "sales" : "ticket");
  }

  if (interaction.customId === "modal:ticketAddMember") {
    const memberId = parseUserId(interaction.fields.getTextInputValue("member"));
    if (!memberId) return interaction.reply({ content: "Informe um ID ou menção válida.", flags: MessageFlags.Ephemeral });
    return addTicketMember(interaction, memberId);
  }

  if (interaction.customId === "modal:ticketTransfer") {
    const memberId = parseUserId(interaction.fields.getTextInputValue("member"));
    if (!memberId) return interaction.reply({ content: "Informe um ID ou menção válida.", flags: MessageFlags.Ephemeral });
    return transferTicket(interaction, memberId);
  }

  if (interaction.customId.startsWith("modal:feedback:")) return handleFeedbackModal(interaction);
  if (interaction.customId.startsWith("modal:profile:bio:")) return handleProfileBioModal(interaction);
  if (interaction.customId.startsWith("modal:community:profileBadges:create:")) return handleCommunityProfileBadgeCreateModal(interaction);
  if (interaction.customId.startsWith("modal:community:profileBadges:assign:")) return handleCommunityProfileBadgeAssignModal(interaction);
  if (interaction.customId.startsWith("modal:community:profileBadges:remove:")) return handleCommunityProfileBadgeRemoveModal(interaction);
  if (interaction.customId === "modal:community:memberCounter:message") {
    const message = interaction.fields.getTextInputValue("message").trim();
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.memberCounter.message = message.slice(0, 400) || "**Membros:**";
    });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
    await syncCommunityMemberCounter(interaction.guild);
    await interaction.message?.edit?.(communitySectionMenu(updated, "memberCounter", interaction.user, interaction.client.user)).catch(() => null);
    return interaction.editReply({ content: "Mensagem do contador atualizada." }).catch(() => null);
  }
  if (interaction.customId.startsWith("modal:devChangelog:")) {
    if (!isDevUserId(interaction.user.id, interaction.guild)) {
      return interaction.reply({ content: "Apenas dev autorizado pode usar este comando.", flags: MessageFlags.Ephemeral });
    }
    const ownerId = interaction.customId.split(":")[2];
    if (interaction.user.id !== ownerId) {
      return interaction.reply({ content: "Somente quem chamou o comando pode publicar este changelog.", flags: MessageFlags.Ephemeral });
    }
    const title = embedText(interaction, interaction.fields.getTextInputValue("title")).slice(0, 256);
    const description = embedText(interaction, interaction.fields.getTextInputValue("description")).slice(0, 4000);
    const colorRaw = interaction.fields.getTextInputValue("color").trim();
    const color = normalizeColor(colorRaw || getGuildConfig(interaction.guild.id).menuColor || "#2B6CFF");
    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(title || "Changelog")
      .setDescription(description || "Sem descrição.")
      .setFooter({ text: `Publicado por ${interaction.user.username}` })
      .setTimestamp();
    await interaction.message?.edit({ components: [] }).catch(() => null);
    await interaction.channel.send({ embeds: [embed] }).catch(() => null);
    return interaction.reply({ content: "Changelog enviado com sucesso.", flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "modal:salesTicketBudget") {
    const amount = parseMoney(interaction.fields.getTextInputValue("amount"));
    if (amount <= 0) return interaction.reply({ content: "Informe um valor válido para o orçamento.", flags: MessageFlags.Ephemeral });
    return sendSalePaymentForAmount(interaction, amount);
  }

  if (interaction.customId?.startsWith("modal:sales") ? !hasSalesAccess(interaction.member) : !hasMenuAccess(interaction.member)) {
    return interaction.reply({ content: `${interaction.member}, você não tem acesso ao painel. Peça para alguém que tenha permissão liberar você.`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === "modal:prefix") {
    const prefix = interaction.fields.getTextInputValue("prefix").trim();
    if (!prefix || prefix.length > 5) return interaction.reply({ content: "Use um prefixo de 1 a 5 caracteres.", flags: MessageFlags.Ephemeral });
    const config = saveGuildConfig(interaction.guild.id, cfg => { cfg.prefix = prefix; });
    updateBotPresence(interaction.client, config.prefix);
    return interaction.update(customizeMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:language") {
    const language = interaction.fields.getTextInputValue("language").trim() || "pt-br";
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.language = language;
    });
    return interaction.update(customizeMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:nickname") {
    const name = interaction.fields.getTextInputValue("name").trim();
    if (name) await interaction.client.user.setUsername(name).catch(() => null);
    return interaction.update(customizeMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:menuColor") {
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim());
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.menuColor = color;
    });
    return interaction.update(customizeMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:community:whitelist:channels") {
    const channelId = parseUserId(interaction.fields.getTextInputValue("channelId"));
    const ticketsChannelId = parseUserId(interaction.fields.getTextInputValue("ticketsChannelId"));
    const logChannelId = parseUserId(interaction.fields.getTextInputValue("logChannelId"));
    if (!channelId || !ticketsChannelId || !logChannelId) {
      return interaction.reply({ content: "Informe IDs válidos para os 3 canais.", flags: MessageFlags.Ephemeral });
    }
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.whitelist.channelId = channelId;
      cfg.community.whitelist.ticketsChannelId = ticketsChannelId;
      cfg.community.whitelist.logChannelId = logChannelId;
    });
    return interaction.update(communitySectionMenu(updated, "whitelist"));
  }

  if (interaction.customId === "modal:community:whitelist:question:add") {
    const question = interaction.fields.getTextInputValue("question").trim();
    if (!question) return interaction.reply({ content: "Pergunta inválida.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.whitelist.questions = cfg.community.whitelist.questions || [];
      if (cfg.community.whitelist.questions.length >= 5) return;
      cfg.community.whitelist.questions.push(question.slice(0, 100));
    });
    return interaction.update(communitySectionMenu(updated, "whitelist_questions"));
  }

  if (interaction.customId === "modal:community:whitelist:question:remove") {
    const index = Number.parseInt(interaction.fields.getTextInputValue("index").trim(), 10) - 1;
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.whitelist.questions = cfg.community.whitelist.questions || [];
      if (index >= 0 && index < cfg.community.whitelist.questions.length) cfg.community.whitelist.questions.splice(index, 1);
    });
    return interaction.update(communitySectionMenu(updated, "whitelist_questions"));
  }

  if (interaction.customId === "modal:community:whitelist:embed:color") {
    const color = interaction.fields.getTextInputValue("color").trim();
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.whitelist.embed = cfg.community.whitelist.embed || { color: cfg.menuColor || "#2B6CFF", items: [] };
      cfg.community.whitelist.embed.color = normalizeColor(color, cfg.community.whitelist.embed.color || cfg.menuColor || "#2B6CFF");
    });
    return interaction.update(communitySectionMenu(updated, "whitelist_embed"));
  }

  if (interaction.customId.startsWith("modal:community:whitelist:embed:text:")) {
    const itemId = interaction.customId.split(":").pop();
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("description"));
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.whitelist.embed = cfg.community.whitelist.embed || { color: cfg.menuColor || "#2B6CFF", items: [] };
      cfg.community.whitelist.embed.items = normalizeWhitelistEmbedItems(cfg.community.whitelist.embed.items || []);
      const data = cfg.community.whitelist.embed.items;
      if (itemId === "new") {
        data.push({ id: `wl_item_${Date.now()}`, type: "text", title, description });
        return;
      }
      const item = data.find(entry => entry.id === itemId);
      if (item) {
        item.type = "text";
        item.title = title;
        item.description = description;
      }
    });
    return interaction.update(communitySectionMenu(updated, "whitelist_embed"));
  }

  if (interaction.customId.startsWith("modal:community:whitelist:embed:separator:")) {
    const itemId = interaction.customId.split(":").pop();
    const value = interaction.fields.getTextInputValue("type").trim().toLowerCase();
    const remove = value === "remover";
    const line = value !== "espaço" && value !== "espaco";
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.whitelist.embed = cfg.community.whitelist.embed || { color: cfg.menuColor || "#2B6CFF", items: [] };
      cfg.community.whitelist.embed.items = normalizeWhitelistEmbedItems(cfg.community.whitelist.embed.items || []);
      const data = cfg.community.whitelist.embed.items;
      if (itemId === "new") {
        data.push({ id: `wl_sep_${Date.now()}`, type: "separator", line });
        return;
      }
      const index = data.findIndex(entry => entry.id === itemId);
      if (index < 0) return;
      if (remove) data.splice(index, 1);
      else data[index] = { ...data[index], type: "separator", line };
    });
    return interaction.update(communitySectionMenu(updated, "whitelist_embed"));
  }

  if (interaction.customId === "modal:community:register:embed:color") {
    const color = interaction.fields.getTextInputValue("color").trim();
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.auto = cfg.community.register.auto || { pages: defaultRegisterPages(), embed: defaultRegisterEmbed(cfg.menuColor) };
      cfg.community.register.auto.embed = cfg.community.register.auto.embed || defaultRegisterEmbed(cfg.menuColor);
      cfg.community.register.auto.embed.color = normalizeColor(color, cfg.community.register.auto.embed.color || cfg.menuColor || "#2B6CFF");
    });
    return interaction.update(communitySectionMenu(updated, "register_embed", interaction.user, interaction.client.user));
  }

  if (interaction.customId.startsWith("modal:community:register:page:")) {
    const pageKey = interaction.customId.split(":").pop();
    const roleIds = ["role1", "role2", "role3", "role4"]
      .map(id => parseUserId(interaction.fields.getTextInputValue(id)))
      .filter(Boolean);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.manual = cfg.community.register.manual || { command: "xregistrar | xreg", pages: defaultRegisterPages() };
      cfg.community.register.auto = cfg.community.register.auto || { pages: defaultRegisterPages(), embed: defaultRegisterEmbed(cfg.menuColor) };
      const target = cfg.community.register.mode === "auto" ? cfg.community.register.auto.pages : cfg.community.register.manual.pages;
      target[pageKey] = Array.from(new Set(roleIds)).slice(0, 4);
    });
    return interaction.update(communitySectionMenu(updated, "register_pages", interaction.user, interaction.client.user));
  }

  if (interaction.customId.startsWith("modal:community:register:embed:text:")) {
    const itemId = interaction.customId.split(":").pop();
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("description"));
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.auto = cfg.community.register.auto || { pages: defaultRegisterPages(), embed: defaultRegisterEmbed(cfg.menuColor) };
      cfg.community.register.auto.embed = cfg.community.register.auto.embed || defaultRegisterEmbed(cfg.menuColor);
      cfg.community.register.auto.embed.items = normalizeWhitelistEmbedItems(cfg.community.register.auto.embed.items || []);
      const data = cfg.community.register.auto.embed.items;
      if (itemId === "new") {
        data.push({ id: `reg_item_${Date.now()}`, type: "text", title, description });
        return;
      }
      const item = data.find(entry => entry.id === itemId);
      if (item) {
        item.type = "text";
        item.title = title;
        item.description = description;
      }
    });
    return interaction.update(communitySectionMenu(updated, "register_embed", interaction.user, interaction.client.user));
  }

  if (interaction.customId.startsWith("modal:community:register:embed:separator:")) {
    const itemId = interaction.customId.split(":").pop();
    const value = interaction.fields.getTextInputValue("type").trim().toLowerCase();
    const remove = value === "remover";
    const line = value !== "espaço" && value !== "espaco";
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.register.auto = cfg.community.register.auto || { pages: defaultRegisterPages(), embed: defaultRegisterEmbed(cfg.menuColor) };
      cfg.community.register.auto.embed = cfg.community.register.auto.embed || defaultRegisterEmbed(cfg.menuColor);
      cfg.community.register.auto.embed.items = normalizeWhitelistEmbedItems(cfg.community.register.auto.embed.items || []);
      const data = cfg.community.register.auto.embed.items;
      if (itemId === "new") {
        data.push({ id: `reg_sep_${Date.now()}`, type: "separator", line });
        return;
      }
      const index = data.findIndex(entry => entry.id === itemId);
      if (index < 0) return;
      if (remove) data.splice(index, 1);
      else data[index] = { ...data[index], type: "separator", line };
    });
    return interaction.update(communitySectionMenu(updated, "register_embed", interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:community:staff:createArea") {
    const name = interaction.fields.getTextInputValue("name").trim();
    if (!name) return interaction.reply({ content: "Nome inválido.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      const areas = cfg.community.staffScore.customAreas || [];
      if (areas.length >= 5) return;
      if (areas.some(area => area.name.toLowerCase() === name.toLowerCase())) return;
      areas.push({ id: `staff_area_${Date.now()}`, name: name.slice(0, 50), enabled: true });
      cfg.community.staffScore.customAreas = areas;
    });
    return interaction.update(communitySectionMenu(updated, "staffScore"));
  }

  if (interaction.customId === "modal:community:staff:logChannel") {
    const channelId = parseUserId(interaction.fields.getTextInputValue("channel"));
    if (!channelId) return interaction.reply({ content: "Canal inválido.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.staffScore.logChannelId = channelId;
    });
    return interaction.update(communitySectionMenu(updated, "staffScore"));
  }

  if (interaction.customId === "modal:community:staff:toggleDefault") {
    const raw = interaction.fields.getTextInputValue("value").toLowerCase();
    const parts = raw.split(/[,\s]+/).filter(Boolean);
    const map = { migracao: "migration", recrutamento: "recruitment", registro: "register", movcall: "movCall" };
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      for (const part of parts) {
        const key = map[part];
        if (key) cfg.community.staffScore.options[key] = !cfg.community.staffScore.options[key];
      }
    });
    return interaction.update(communitySectionMenu(updated, "staffScore"));
  }

  if (interaction.customId.startsWith("modal:community:staff:embed:")) {
    const field = interaction.customId.split(":")[4];
    const value = interaction.fields.getTextInputValue("value").trim();
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.staffScore.rankEmbed = cfg.community.staffScore.rankEmbed || {};
      if (field === "description" || field === "title") cfg.community.staffScore.rankEmbed[field] = embedText(interaction, value);
      if (field === "image" || field === "thumbnail") cfg.community.staffScore.rankEmbed[field] = value;
    });
    return interaction.update(communitySectionMenu(updated, "staffScore_embed"));
  }

  if (interaction.customId === "modal:community:ranks:settings:hours") {
    const value = interaction.fields.getTextInputValue("value").trim() || "N/A";
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.settings.doubleTime = value;
    });
    return interaction.update(communitySectionMenu(updated, "ranks_call"));
  }

  if (interaction.customId === "modal:community:ranks:call:resetDays") {
    const days = Math.max(1, Number.parseInt(interaction.fields.getTextInputValue("days").trim(), 10) || 60);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.call.resetDays = days;
    });
    return interaction.update(communitySectionMenu(updated, "ranks_call"));
  }

  if (interaction.customId === "modal:community:ranks:chat:messages") {
    const value = Math.max(1, Number.parseInt(interaction.fields.getTextInputValue("value").trim(), 10) || 100);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.chat.messagesPerLevel = value;
    });
    return interaction.update(communitySectionMenu(updated, "ranks_chat"));
  }

  if (interaction.customId === "modal:community:ranks:chat:levelRole") {
    const roleId = parseUserId(interaction.fields.getTextInputValue("role"));
    const level = Math.max(1, Number.parseInt(interaction.fields.getTextInputValue("level").trim(), 10) || 1);
    if (!roleId) return interaction.reply({ content: "ID do cargo inválido.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.chat.levelRoles = cfg.community.ranks.chat.levelRoles || [];
      cfg.community.ranks.chat.levelRoles = cfg.community.ranks.chat.levelRoles.filter(item => item.level !== level);
      cfg.community.ranks.chat.levelRoles.push({ level, roleId });
    });
    return interaction.update(communitySectionMenu(updated, "ranks_chat"));
  }

  if (interaction.customId === "modal:community:ranks:levelup:message") {
    const value = embedText(interaction, interaction.fields.getTextInputValue("value"));
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.levelUp.message = value;
    });
    return interaction.update(communitySectionMenu(updated, "ranks_levelup"));
  }

  if (interaction.customId === "modal:community:ranks:levelup:time") {
    const value = Math.max(0, Number.parseInt(interaction.fields.getTextInputValue("value").trim(), 10) || 0);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.levelUp.deleteAfterSeconds = value;
    });
    return interaction.update(communitySectionMenu(updated, "ranks_levelup"));
  }

  if (interaction.customId.startsWith("modal:community:ranks:user:")) {
    const action = interaction.customId.split(":")[4];
    const userId = parseUserId(interaction.fields.getTextInputValue("user"));
    if (!userId) return interaction.reply({ content: "ID de usuário inválido.", flags: MessageFlags.Ephemeral });
    const valueRaw = action === "blacklist" ? "0" : interaction.fields.getTextInputValue("value");
    const value = Math.max(0, Number.parseInt(String(valueRaw).trim(), 10) || 0);
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.ranks.chat.users = cfg.community.ranks.chat.users || {};
      const row = cfg.community.ranks.chat.users[userId] || { messages: 0, level: 0 };
      if (action === "add") row.level = Math.max(0, Number(row.level || 0) + value);
      if (action === "remove") row.level = Math.max(0, Number(row.level || 0) - value);
      if (action === "set") row.level = value;
      cfg.community.ranks.chat.users[userId] = row;
      if (action === "blacklist") {
        cfg.community.ranks.userPanel.blockedUserIds = cfg.community.ranks.userPanel.blockedUserIds || [];
        const has = cfg.community.ranks.userPanel.blockedUserIds.includes(userId);
        cfg.community.ranks.userPanel.blockedUserIds = has
          ? cfg.community.ranks.userPanel.blockedUserIds.filter(id => id !== userId)
          : [...cfg.community.ranks.userPanel.blockedUserIds, userId];
      }
    });
    return interaction.update(communitySectionMenu(updated, "ranks_userpanel"));
  }

  if (interaction.customId.startsWith("modal:community:giveaway:embed:")) {
    const field = interaction.customId.split(":")[4];
    const value = interaction.fields.getTextInputValue("value").trim();
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      ensureCommunityConfig(cfg);
      cfg.community.giveaway.embed = cfg.community.giveaway.embed || {
        title: "Título",
        description: "Todos os campos vazios não irão aparecer ao enviar a mensagem.",
        image: null,
        thumbnail: null,
        color: cfg.menuColor || "#2B6CFF"
      };
      if (field === "title" || field === "description") cfg.community.giveaway.embed[field] = embedText(interaction, value);
      if (field === "color") cfg.community.giveaway.embed.color = normalizeColor(value, cfg.menuColor || "#2B6CFF");
      if (field === "image" || field === "thumbnail") cfg.community.giveaway.embed[field] = value;
    });
    return interaction.update(communitySectionMenu(updated, "giveaway_embed"));
  }

  if (interaction.customId === "modal:salesPixMp") {
    const token = interaction.fields.getTextInputValue("token").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.pix.mercadoPagoToken = token || null;
      if (token) cfg.sales.pix.mode = "mercadopago";
    });
    return interaction.update(salesPixMenu(config));
  }

  if (interaction.customId === "modal:salesPixManual") {
    const key = interaction.fields.getTextInputValue("key").trim();
    const message = interaction.fields.getTextInputValue("message").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.pix.manualKey = key || null;
      cfg.sales.pix.manualMessage = message || "Envie o comprovante após o pagamento.";
      if (key) cfg.sales.pix.mode = "manual";
    });
    return interaction.update(salesPixMenu(config));
  }

  if (interaction.customId === "modal:salesTicketRename") {
    const name = interaction.fields.getTextInputValue("name").trim().slice(0, 100);
    if (!name) return interaction.reply({ content: "Nome inválido.", flags: MessageFlags.Ephemeral });
    const config = saveSalesTicketConfig(interaction.guild.id, view => {
      const panelId = view.ticket.selectedPanelId;
      if (!panelId || !view.ticketPanels[panelId]) return;
      view.ticketPanels[panelId].name = name;
    });
    return interaction.update(salesTicketManageListMenu(config));
  }

  if (interaction.customId === "modal:salesTicketSchedule") {
    const schedule = interaction.fields.getTextInputValue("schedule").trim();
    const config = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (panel) panel.schedule = schedule && schedule.toLowerCase() !== "n/a" ? schedule : null;
    });
    return interaction.update(salesTicketManageMenu(config, config.sales.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:salesTicketAutomaticMessage") {
    const currentConfig = getGuildConfig(interaction.guild.id);
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("message"));
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), currentConfig.menuColor);
    const thumbnail = interaction.fields.getTextInputValue("thumbnail").trim();
    const image = interaction.fields.getTextInputValue("image").trim();
    const updated = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      if (!panel) return;
      const previous = panel.automaticMessage || defaultTicketAutomaticMessage();
      panel.automaticMessage = {
        enabled: previous.enabled !== false,
        title: title || "Assistente de Vendas da Nox",
        description: description || defaultTicketAutomaticMessage().description,
        color,
        thumbnail: thumbnail || null,
        image: image || null
      };
    });
    return interaction.update(salesTicketAutomaticMessageMenu(updated, updated.sales.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:salesTicketSelectAdvanced") {
    const categoryId = interaction.fields.getTextInputValue("category").trim();
    const channelPrefix = interaction.fields.getTextInputValue("prefix").trim();
    const roleIds = interaction.fields.getTextInputValue("staff")
      .split(/[,\s]+/)
      .map(roleId => roleId.trim())
      .filter(roleId => /^\d{17,20}$/.test(roleId))
      .slice(0, 5);
    const config = saveSalesTicketConfig(interaction.guild.id, view => {
      const panel = view.ticketPanels[view.ticket.selectedPanelId];
      const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
      if (!option) return;
      option.categoryId = /^\d{17,20}$/.test(categoryId) ? categoryId : null;
      if (option.categoryId) panel.useTopic = false;
      option.channelPrefix = sanitizeChannelPrefix(channelPrefix || option.title || "ticket");
      option.roleIds = roleIds;
    });
    const optionId = config.sales.ticketPanels[config.sales.ticket.selectedPanelId].selectedSelectOptionId;
    return interaction.update(salesTicketSelectOptionMenu(config, optionId));
  }

  if (interaction.customId === "modal:salesProductCreate" || interaction.customId === "modal:salesProductEdit") {
    const name = interaction.fields.getTextInputValue("name").trim();
    const description = interaction.fields.getTextInputValue("description").trim();
    const price = parseMoney(interaction.fields.getTextInputValue("price"));
    if (!name || price <= 0) return interaction.reply({ content: "Informe nome e valor válido para o produto.", flags: MessageFlags.Ephemeral });
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      if (interaction.customId === "modal:salesProductCreate") {
        const id = `product_${Date.now()}`;
        cfg.sales.products[id] = {
          id,
          name,
          description: description || null,
          price,
          stock: 0,
          salePanelId: null,
          saleLogs: defaultProductSaleLogs(),
          embed: {
            title: name,
            description: description || null,
            color: cfg.menuColor || "#2B6CFF",
            thumbnail: null
          },
          createdAt: Date.now()
        };
        cfg.sales.selectedProductId = id;
      } else {
        const product = getMutableSelectedSalesProduct(cfg);
        if (product) {
          product.name = name;
          product.description = description || null;
          product.price = price;
          product.embed = { ...(product.embed || {}), title: product.embed?.title || name, description: product.embed?.description || description || null };
        }
      }
    });
    return interaction.update(salesProductManageMenu(config, config.sales.selectedProductId));
  }

  if (interaction.customId === "modal:salesProductStock") {
    const amount = Math.max(0, Math.floor(Number(interaction.fields.getTextInputValue("amount").trim()) || 0));
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (product) product.stock = Math.max(0, Number(product.stock || 0) + amount);
    });
    return interaction.update(salesProductManageMenu(config, config.sales.selectedProductId));
  }

  if (interaction.customId === "modal:salesProductEmbed") {
    const currentConfig = getGuildConfig(interaction.guild.id);
    const title = interaction.fields.getTextInputValue("title").trim();
    const description = interaction.fields.getTextInputValue("description").trim();
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), currentConfig.menuColor);
    const thumbnail = interaction.fields.getTextInputValue("thumbnail").trim();
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const product = getMutableSelectedSalesProduct(cfg);
      if (product) product.embed = { title: title || product.name, description: description || product.description || null, color, thumbnail: thumbnail || null };
    });
    return interaction.update(salesProductManageMenu(updated, updated.sales.selectedProductId));
  }

  if (interaction.customId === "modal:salesAutoMessage") {
    const message = interaction.fields.getTextInputValue("message").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.sales.autoMessage.message = message || cfg.sales.autoMessage.message;
      cfg.sales.autoMessage.enabled = true;
    });
    return interaction.update(salesAutoMessageMenu(config));
  }

  if (interaction.customId === "modal:feedbackMessage") {
    const message = interaction.fields.getTextInputValue("message").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.feedback.message = message || cfg.feedback.message;
    });
    return interaction.update(feedbackMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:feedbackFallback") {
    const message = interaction.fields.getTextInputValue("message").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.feedback.fallbackMessage = message || cfg.feedback.fallbackMessage;
    });
    return interaction.update(feedbackMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:bot") {
    const name = interaction.fields.getTextInputValue("name").trim();
    const avatar = interaction.fields.getTextInputValue("avatar").trim();
    const banner = interaction.fields.getTextInputValue("banner").trim();
    if (name) await interaction.client.user.setUsername(name).catch(() => null);
    if (avatar) await interaction.client.user.setAvatar(avatar).catch(() => null);
    if (banner && typeof interaction.client.user.setBanner === "function") {
      await interaction.client.user.setBanner(banner).catch(() => null);
    }
    return interaction.update(customizeMenu(getGuildConfig(interaction.guild.id), interaction.user, interaction.client.user));
  }

  if (interaction.customId.startsWith("modal:log:")) {
    const type = interaction.customId.split(":")[2];
    const channelId = interaction.fields.getTextInputValue("channel").trim();
    const channel = interaction.guild.channels.cache.get(channelId);
    if (!channel?.isTextBased()) return interaction.reply({ content: "Canal inválido.", flags: MessageFlags.Ephemeral });
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      if (type === "ticket") cfg.ticket.logChannelId = channelId;
      else cfg.logs[type] = channelId;
    });
    return interaction.update(logMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:autoRole") {
    const roleId = interaction.fields.getTextInputValue("role").trim();
    const enabledInput = interaction.fields.getTextInputValue("enabled");
    const botsInput = interaction.fields.getTextInputValue("bots");
    const role = interaction.guild.roles.cache.get(roleId);
    if (!role) return interaction.reply({ content: "Cargo inválido. Use o ID de um cargo do servidor.", flags: MessageFlags.Ephemeral });
    if (role.managed) return interaction.reply({ content: "Esse cargo é gerenciado por integração e não pode ser usado como autocargo.", flags: MessageFlags.Ephemeral });

    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.autoRole.roleId = roleId;
      cfg.autoRole.enabled = yesNo(enabledInput);
      cfg.autoRole.includeBots = yesNo(botsInput);
    });

    return interaction.update(serverSectionMenu(config, "autorole"));
  }

  if (interaction.customId === "modal:welcomeTime") {
    const seconds = Math.max(0, Math.min(600, Number(interaction.fields.getTextInputValue("seconds").trim()) || 30));
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.deleteAfter = seconds;
    });
    return interaction.update(serverSectionMenu(config, "welcome"));
  }

  if (interaction.customId === "modal:welcomeMessage") {
    const message = interaction.fields.getTextInputValue("message").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.welcome.message = message || "Bem-vindo {member} ao {servername}!";
    });
    return interaction.update(serverSectionMenu(config, "welcome"));
  }

  if (interaction.customId === "modal:cleanupTime") {
    const time = interaction.fields.getTextInputValue("time").trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      return interaction.reply({ content: "Horário inválido. Use o formato HH:MM, exemplo: 03:00.", flags: MessageFlags.Ephemeral });
    }
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.messageCleanup.time = time;
      cfg.messageCleanup.lastRunDate = null;
    });
    return interaction.update(serverSectionMenu(config, "messagecleanup"));
  }

  if (interaction.customId === "modal:cleanupEmbed") {
    const currentConfig = getGuildConfig(interaction.guild.id);
    const title = embedText(interaction, interaction.fields.getTextInputValue("title")) || "Limpeza de mensagens";
    const description = embedText(interaction, interaction.fields.getTextInputValue("description")) || "Este canal será limpo em 10 segundos.";
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), currentConfig.menuColor);
    const image = interaction.fields.getTextInputValue("image").trim() || null;
    const footer = interaction.fields.getTextInputValue("footer").trim() || null;
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.messageCleanup.warningEmbed = { title, description, color, image, thumbnail: null, footer };
    });
    return interaction.update(serverSectionMenu(updated, "messagecleanup"));
  }

  if (interaction.customId === "modal:autoReactionAdd") {
    const channelId = interaction.fields.getTextInputValue("channel").trim();
    const emojis = interaction.fields.getTextInputValue("emoji").split(/\s+/).map(item => item.trim()).filter(Boolean).slice(0, 5);
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.autoReactions.items = cfg.autoReactions.items || [];
      cfg.autoReactions.items.push({ channelId: /^\d{17,20}$/.test(channelId) ? channelId : null, emojis });
      cfg.autoReactions.items = cfg.autoReactions.items.slice(-20);
      cfg.autoReactions.enabled = true;
    });
    return interaction.update(serverSectionMenu(config, "autoreactions"));
  }

  if (interaction.customId === "modal:userReactionChannels") {
    const channels = interaction.fields.getTextInputValue("channels").split(/[,\s]+/).map(item => item.trim()).filter(id => /^\d{17,20}$/.test(id));
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.userReactions.channels = channels;
    });
    return interaction.update(serverSectionMenu(config, "userreactions"));
  }

  if (interaction.customId === "modal:userReactionUsers") {
    const userId = interaction.fields.getTextInputValue("user").trim();
    const emojis = interaction.fields.getTextInputValue("emojis").split(/\s+/).map(item => item.trim()).filter(Boolean).slice(0, 5);
    if (!/^\d{17,20}$/.test(userId)) return interaction.reply({ content: "ID de usuário inválido.", flags: MessageFlags.Ephemeral });
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.userReactions.users = cfg.userReactions.users || {};
      cfg.userReactions.users[userId] = emojis;
      cfg.userReactions.enabled = true;
    });
    return interaction.update(serverSectionMenu(config, "userreactions"));
  }

  if (interaction.customId === "modal:autoMessageAdd") {
    const channelId = interaction.fields.getTextInputValue("channel").trim();
    const intervalMinutes = Math.max(1, Math.min(1440, Number(interaction.fields.getTextInputValue("interval").trim()) || 60));
    const mode = interaction.fields.getTextInputValue("mode").trim().toLowerCase() === "embed" ? "embed" : "normal";
    const message = interaction.fields.getTextInputValue("message").trim();
    if (!interaction.guild.channels.cache.get(channelId)?.isTextBased?.()) return interaction.reply({ content: "Canal inválido.", flags: MessageFlags.Ephemeral });
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.autoMessages.items = cfg.autoMessages.items || [];
      const item = { id: `auto_${Date.now()}`, channelId, intervalMinutes, mode, message, enabled: true, lastSentAt: null };
      cfg.autoMessages.items.push(item);
      cfg.autoMessages.items = cfg.autoMessages.items.slice(-10);
      cfg.autoMessages.selectedItemId = item.id;
      cfg.autoMessages.enabled = true;
    });
    return interaction.update(serverSectionMenu(config, "automessage"));
  }

  if (interaction.customId === "modal:securitySettings") {
    const allowed = ["delete", "timeout", "kick", "ban", "log"];
    const actionInput = interaction.fields.getTextInputValue("action").trim().toLowerCase();
    const [limitInput, windowInput] = interaction.fields.getTextInputValue("spam").split(",");
    const timeoutSeconds = Math.max(5, Math.min(2419200, Number(interaction.fields.getTextInputValue("timeout").trim()) || 60));
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.action = allowed.includes(actionInput) ? actionInput : "timeout";
      cfg.security.spamLimit = Math.max(4, Math.min(20, Number(limitInput) || 4));
      cfg.security.spamWindowSeconds = Math.max(2, Math.min(60, Number(windowInput) || 2));
      cfg.security.timeoutSeconds = timeoutSeconds;
      cfg.security.observeOnly = yesNo(interaction.fields.getTextInputValue("observe"));
    });
    return interaction.update(securityMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:securityBackupInterval") {
    const hours = Math.max(1, Math.min(168, Number(interaction.fields.getTextInputValue("hours").trim()) || 6));
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.configBackups = cfg.security.configBackups || {};
      cfg.security.configBackups.intervalMinutes = hours * 60;
    });
    return interaction.update(securityOptionMenu(updated, "backupRestoreAuto", interaction.client.user));
  }

  if (interaction.customId === "modal:security:inviteCleanup:interval") {
    const minutes = Math.max(1, Math.min(10080, Number(interaction.fields.getTextInputValue("minutes").trim()) || 60));
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.inviteCleanup = cfg.security.inviteCleanup || defaultInviteCleanupConfig();
      cfg.security.inviteCleanup.intervalMinutes = minutes;
    });
    return interaction.update(securityOptionMenu(updated, "inviteCleanup", interaction.client.user));
  }

  if (interaction.customId === "modal:securityAdvanced") {
    const parseCsvIds = (value) => String(value || "")
      .split(/[,\s]+/)
      .map(item => item.trim())
      .filter(item => /^\d{17,20}$/.test(item))
      .slice(0, 100);
    const onOff = (value, fallback = true) => {
      const text = String(value || "").trim().toLowerCase();
      if (["on", "sim", "true", "1"].includes(text)) return true;
      if (["off", "nao", "não", "false", "0"].includes(text)) return false;
      return fallback;
    };
    const nums = (parts, idx, min, max, fallback) => {
      const n = Number(parts[idx]);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Math.min(max, Math.floor(n)));
    };

    const trustedUsers = parseCsvIds(interaction.fields.getTextInputValue("trustedUsers"));
    const trustedBots = parseCsvIds(interaction.fields.getTextInputValue("trustedBots"));
    const dmUsers = parseCsvIds(interaction.fields.getTextInputValue("dmUsers"));

    const b = interaction.fields.getTextInputValue("backup").split(",").map(v => v.trim());
    const controlsRaw = interaction.fields.getTextInputValue("controls");
    const segments = String(controlsRaw || "").split(";").map(item => item.trim()).filter(Boolean);
    const controlMap = {};
    for (const segment of segments) {
      const [key, value] = segment.split(":");
      if (!key || typeof value === "undefined") continue;
      controlMap[key.trim().toLowerCase()] = value.trim();
    }

    const q = String(controlMap.q || "on|15|sim").split("|").map(v => v.trim());
    const m = String(controlMap.m || "on|3|15").split("|").map(v => v.trim());
    const r = String(controlMap.r || "on|4|10").split("|").map(v => v.trim());
    const dmOwnerValue = String(controlMap.dm || "on").trim();
    const emergencyMinutes = Number(String(controlMap.e || "30").trim());
    const backupChannelId = /^\d{17,20}$/.test(b[3] || "") ? b[3] : null;

    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.security = cfg.security || {};
      cfg.security.trustedUserIds = trustedUsers;
      cfg.security.trustedBotIds = trustedBots;

      cfg.security.incidentAlerts = cfg.security.incidentAlerts || {};
      cfg.security.incidentAlerts.userIds = dmUsers;

      cfg.security.botQuarantine = cfg.security.botQuarantine || {};
      cfg.security.botQuarantine.enabled = onOff(q[0], true);
      cfg.security.botQuarantine.minutes = nums(q, 1, 1, 240, 15);
      cfg.security.botQuarantine.removeDangerousRoles = onOff(q[2], true);

      cfg.security.antiMassCreate = cfg.security.antiMassCreate || {};
      cfg.security.antiMassCreate.enabled = onOff(m[0], true);
      cfg.security.antiMassCreate.limit = nums(m, 1, 2, 20, 3);
      cfg.security.antiMassCreate.windowSeconds = nums(m, 2, 5, 120, 15);

      cfg.security.commandRateLimit = cfg.security.commandRateLimit || {};
      cfg.security.commandRateLimit.enabled = onOff(r[0], true);
      cfg.security.commandRateLimit.limit = nums(r, 1, 2, 20, 4);
      cfg.security.commandRateLimit.windowSeconds = nums(r, 2, 2, 120, 10);

      cfg.security.incidentAlerts.enabled = true;
      cfg.security.incidentAlerts.dmOwner = onOff(dmOwnerValue, true);

      cfg.security.configBackups = cfg.security.configBackups || {};
      cfg.security.configBackups.enabled = onOff(b[0], true);
      cfg.security.configBackups.intervalMinutes = nums(b, 1, 30, 1440, 360);
      cfg.security.configBackups.keep = nums(b, 2, 1, 100, 20);
      cfg.security.configBackups.channelId = backupChannelId;

      cfg.security.emergencyMode = cfg.security.emergencyMode || {};
      cfg.security.emergencyMode.durationMinutes = Number.isFinite(emergencyMinutes)
        ? Math.max(5, Math.min(720, Math.floor(emergencyMinutes)))
        : 30;
    });

    return interaction.update(securityMenu(updated, interaction.user, interaction.client.user));
  }
  if (interaction.customId === "modal:createTicketPanel") {
    const panelId = `panel_${Date.now()}`;
    const name = interaction.fields.getTextInputValue("name").trim();
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("description"));
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), "#2B6CFF");
    const panelChannelId = interaction.fields.getTextInputValue("panel").trim() || null;

    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.ticketPanels[panelId] = {
        name,
        categoryId: null,
        reserveCategoryId: null,
        panelChannelId,
        staffRoleId: null,
        logChannelId: null,
        title,
        description,
        color,
        image: null,
        bannerImage: null,
        thumbnailImage: null,
        openMessage: "Descreva seu problema e aguarde a equipe.",
        automaticMessage: defaultTicketAutomaticMessage(),
        useTopic: false,
        useButton: true,
        useSelectMenu: false,
        ticketLimit: "global",
        button: {
          label: "Abrir Ticket",
          description: "Uma descrição boladona sobre o ticket.",
          emoji: null,
          color: "Success"
        },
        selectOptions: [],
        selectedSelectOptionId: null,
        schedule: null
      };
      cfg.ticket.selectedPanelId = panelId;
    });

    return interaction.update(ticketManageMenu(config, panelId));
  }

  if (interaction.customId === "modal:ticketConfig") {
    const panelChannelId = interaction.fields.getTextInputValue("panel").trim();
    const category = interaction.fields.getTextInputValue("category").trim();
    const staff = interaction.fields.getTextInputValue("staff").trim();
    const log = interaction.fields.getTextInputValue("log").trim();
    const openMessage = interaction.fields.getTextInputValue("openMessage").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panelId = cfg.ticket.selectedPanelId;
      if (!panelId || !cfg.ticketPanels[panelId]) return;
      cfg.ticketPanels[panelId].panelChannelId = panelChannelId || null;
      cfg.ticketPanels[panelId].categoryId = category || null;
      if (category) cfg.ticketPanels[panelId].useTopic = false;
      cfg.ticketPanels[panelId].staffRoleId = staff || null;
      cfg.ticketPanels[panelId].staffRoleIds = staff ? [staff] : [];
      cfg.ticketPanels[panelId].logChannelId = log || null;
      cfg.ticketPanels[panelId].openMessage = openMessage || cfg.ticketPanels[panelId].openMessage;
    });
    return interaction.update(ticketManageMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:ticketRename") {
    const name = interaction.fields.getTextInputValue("name").trim().slice(0, 100);
    if (!name) return interaction.reply({ content: "Nome inválido.", flags: MessageFlags.Ephemeral });
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panelId = cfg.ticket.selectedPanelId;
      if (!panelId || !cfg.ticketPanels[panelId]) return;
      cfg.ticketPanels[panelId].name = name;
    });
    return interaction.update(ticketManageListMenu(config));
  }

  if (interaction.customId === "modal:ticketAppearance") {
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panelId = cfg.ticket.selectedPanelId;
      if (!panelId || !cfg.ticketPanels[panelId]) return;
      cfg.ticketPanels[panelId].name = interaction.fields.getTextInputValue("name").trim() || cfg.ticketPanels[panelId].name;
      cfg.ticketPanels[panelId].title = embedText(interaction, interaction.fields.getTextInputValue("title")) || cfg.ticketPanels[panelId].title;
      cfg.ticketPanels[panelId].description = embedText(interaction, interaction.fields.getTextInputValue("description")) || cfg.ticketPanels[panelId].description;
      cfg.ticketPanels[panelId].color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), cfg.ticketPanels[panelId].color);
      cfg.ticketPanels[panelId].bannerImage = interaction.fields.getTextInputValue("image").trim() || cfg.ticketPanels[panelId].bannerImage || null;
      cfg.ticketPanels[panelId].image = cfg.ticketPanels[panelId].bannerImage;
    });
    return interaction.update(ticketManageMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId.startsWith("modal:ticketEmbedColor:")) {
    const kind = interaction.customId.split(":")[2];
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), "#2B6CFF");
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      const key = kind === "internal" ? "internalEmbed" : "panelEmbed";
      panel[key] = panel[key] || { color, items: [] };
      panel[key].color = color;
      if (kind === "panel") panel.color = color;
    });
    return interaction.update(ticketEmbedConfigMenu(config, kind));
  }

  if (interaction.customId.startsWith("modal:ticketEmbedText:")) {
    const [, , kind, itemId] = interaction.customId.split(":");
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("description"));
    const thumbnail = interaction.fields.getTextInputValue("thumbnail").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      const key = kind === "internal" ? "internalEmbed" : "panelEmbed";
      panel[key] = panel[key] || { color: panel.color || "#2B6CFF", items: [] };
      if (itemId === "new") {
        panel[key].items.push({ id: `item_${Date.now()}`, type: "text", title, description, thumbnail: thumbnail || null });
      } else {
        const item = panel[key].items.find(entry => entry.id === itemId);
        if (item) {
          item.title = title;
          item.description = description;
          item.thumbnail = thumbnail || null;
        }
      }
      if (kind === "panel") {
        panel.title = title || panel.title;
        panel.description = description || panel.description;
        if (thumbnail) panel.thumbnailImage = thumbnail;
      } else {
        panel.openMessage = description || title || panel.openMessage;
      }
    });
    return interaction.update(ticketEmbedConfigMenu(config, kind));
  }

  if (interaction.customId.startsWith("modal:ticketEmbedGallery:")) {
    const [, , kind, itemId] = interaction.customId.split(":");
    const images = parseImageLinks(interaction.fields.getTextInputValue("images"));
    if (!images.length) {
      const config = getGuildConfig(interaction.guild.id);
      const panelId = config.ticket.selectedPanelId;
      setUploadSession(interaction.guild.id, interaction.user.id, "ticket:embedImage", {
        kind,
        itemId,
        panelId,
        channelId: interaction.channelId,
        messageId: interaction.message?.id || null
      });
      return interaction.reply({ content: "Envie até 10 imagens/GIFs como anexo ou cole links neste canal em até 5 minutos.", flags: MessageFlags.Ephemeral });
    }
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      const key = kind === "internal" ? "internalEmbed" : "panelEmbed";
      panel[key] = panel[key] || { color: panel.color || "#2B6CFF", items: [] };
      if (itemId === "new") panel[key].items.push({ id: `item_${Date.now()}`, type: "gallery", images });
      else {
        const item = panel[key].items.find(entry => entry.id === itemId);
        if (item) item.images = images;
      }
      if (kind === "panel" && images[0]) {
        panel.bannerImage = images[0];
        panel.image = images[0];
      }
    });
    return interaction.update(ticketEmbedConfigMenu(config, kind));
  }

  if (interaction.customId.startsWith("modal:ticketEmbedSeparator:")) {
    const [, , kind, itemId] = interaction.customId.split(":");
    const type = interaction.fields.getTextInputValue("type").trim().toLowerCase();
    const spacing = interaction.fields.getTextInputValue("spacing").trim().toLowerCase();
    const remove = ["remover", "remove", "deletar", "delete"].includes(type);
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      const key = kind === "internal" ? "internalEmbed" : "panelEmbed";
      panel[key] = panel[key] || { color: panel.color || "#2B6CFF", items: [] };
      panel[key].items = normalizeTicketEmbedItems(panel[key].items || []);
      if (remove) {
        panel[key].items = panel[key].items.filter(entry => entry.id !== itemId);
        return;
      }
      const separator = {
        id: itemId === "new" ? `item_${Date.now()}` : itemId,
        type: "separator",
        line: type !== "espaco" && type !== "espaço" && type !== "sem linha",
        size: spacing === "grande" ? "grande" : "pequeno"
      };
      if (itemId === "new") panel[key].items.push(separator);
      else {
        const index = panel[key].items.findIndex(entry => entry.id === itemId);
        if (index >= 0) panel[key].items[index] = { ...panel[key].items[index], ...separator };
      }
    });
    return interaction.update(ticketEmbedConfigMenu(config, kind));
  }

  if (interaction.customId === "modal:ticketSchedule") {
    const schedule = interaction.fields.getTextInputValue("schedule").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) panel.schedule = schedule && schedule.toLowerCase() !== "n/a" ? schedule : null;
    });
    return interaction.update(ticketManageMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:ticketAutomaticMessage") {
    const currentConfig = getGuildConfig(interaction.guild.id);
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("message"));
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), currentConfig.menuColor);
    const thumbnail = interaction.fields.getTextInputValue("thumbnail").trim();
    const image = interaction.fields.getTextInputValue("image").trim();
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      const previous = panel.automaticMessage || defaultTicketAutomaticMessage();
      panel.automaticMessage = {
        enabled: previous.enabled !== false,
        title: title || "Assistente Virtual da Nox",
        description: description || defaultTicketAutomaticMessage().description,
        color,
        thumbnail: thumbnail || null,
        image: image || null
      };
    });
    return interaction.update(ticketAutomaticMessageMenu(updated, updated.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:ticketSelectAdd" || interaction.customId === "modal:ticketSelectEdit") {
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("description"));
    const emoji = interaction.fields.getTextInputValue("emoji").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (!panel) return;
      panel.selectOptions = panel.selectOptions || [];
      if (interaction.customId === "modal:ticketSelectAdd") {
        const option = {
          id: `option_${Date.now()}`,
          title,
          description: description || null,
          emoji: emoji || null,
          roleIds: [],
          embed: null
        };
        panel.selectOptions.push(option);
        panel.selectedSelectOptionId = option.id;
        panel.useSelectMenu = true;
        panel.useButton = false;
      } else {
        const option = panel.selectOptions.find(item => item.id === panel.selectedSelectOptionId);
        if (option) {
          option.title = title || option.title;
          option.description = description || null;
          option.emoji = emoji || null;
        }
      }
    });
    const panel = config.ticketPanels[config.ticket.selectedPanelId];
    return interaction.update(ticketSelectOptionMenu(config, panel.selectedSelectOptionId));
  }

  if (interaction.customId === "modal:ticketSelectEmbed") {
    const title = embedText(interaction, interaction.fields.getTextInputValue("title"));
    const description = embedText(interaction, interaction.fields.getTextInputValue("description"));
    const color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), "#2B6CFF");
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
      if (option) option.embed = { title, description, color };
    });
    const optionId = config.ticketPanels[config.ticket.selectedPanelId].selectedSelectOptionId;
    return interaction.update(ticketSelectOptionMenu(config, optionId));
  }

  if (interaction.customId === "modal:ticketSelectAdvanced") {
    const categoryId = interaction.fields.getTextInputValue("category").trim();
    const channelPrefix = interaction.fields.getTextInputValue("prefix").trim();
    const roleIds = interaction.fields.getTextInputValue("staff")
      .split(/[,\s]+/)
      .map(roleId => roleId.trim())
      .filter(roleId => /^\d{17,20}$/.test(roleId))
      .slice(0, 5);
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      const option = panel?.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
      if (!option) return;
      option.categoryId = /^\d{17,20}$/.test(categoryId) ? categoryId : null;
      if (option.categoryId) panel.useTopic = false;
      option.channelPrefix = sanitizeChannelPrefix(channelPrefix || option.title || "ticket");
      option.roleIds = roleIds;
    });
    const optionId = config.ticketPanels[config.ticket.selectedPanelId].selectedSelectOptionId;
    return interaction.update(ticketSelectOptionMenu(config, optionId));
  }

  if (interaction.customId === "modal:ticketButtonDescription") {
    const description = embedText(interaction, interaction.fields.getTextInputValue("description"));
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.button = panel.button || {};
        panel.button.description = description || panel.description;
      }
    });
    return interaction.update(ticketButtonMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:ticketButtonEmoji") {
    const emoji = interaction.fields.getTextInputValue("emoji").trim();
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.button = panel.button || {};
        panel.button.emoji = emoji || null;
      }
    });
    return interaction.update(ticketButtonMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:ticketButtonColor") {
    const color = interaction.fields.getTextInputValue("color").trim();
    const allowed = ["Primary", "Secondary", "Success", "Danger"];
    const normalized = allowed.find(item => item.toLowerCase() === color.toLowerCase()) || "Success";
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      const panel = cfg.ticketPanels[cfg.ticket.selectedPanelId];
      if (panel) {
        panel.button = panel.button || {};
        panel.button.color = normalized;
      }
    });
    return interaction.update(ticketButtonMenu(config, config.ticket.selectedPanelId));
  }

  if (interaction.customId === "modal:embedConfig") {
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.embed.title = embedText(interaction, interaction.fields.getTextInputValue("title")) || cfg.embed.title;
      cfg.embed.description = embedText(interaction, interaction.fields.getTextInputValue("description")) || cfg.embed.description;
      cfg.embed.color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), cfg.embed.color);
      cfg.embed.image = interaction.fields.getTextInputValue("image").trim() || null;
      cfg.embed.footer = interaction.fields.getTextInputValue("footer").trim() || null;
    });
    return interaction.update(embedMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:embedTemplateSave") {
    const name = interaction.fields.getTextInputValue("name").trim().toLowerCase();
    if (!name) return interaction.reply({ content: "Nome inválido.", flags: MessageFlags.Ephemeral });
    const config = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.embed.templates = cfg.embed.templates || {};
      cfg.embed.templates[name] = {
        title: cfg.embed.title,
        description: cfg.embed.description,
        color: cfg.embed.color,
        image: cfg.embed.image,
        thumbnail: cfg.embed.thumbnail,
        footer: cfg.embed.footer,
        author: cfg.embed.author,
        fields: cfg.embed.fields || []
      };
    });
    return interaction.update(embedMenu(config, interaction.user, interaction.client.user));
  }

  if (interaction.customId === "modal:embedTemplateLoad") {
    const name = interaction.fields.getTextInputValue("name").trim().toLowerCase();
    const config = getGuildConfig(interaction.guild.id);
    const template = config.embed.templates?.[name];
    if (!template) return interaction.reply({ content: "Template não encontrado.", flags: MessageFlags.Ephemeral });
    const updated = saveGuildConfig(interaction.guild.id, cfg => {
      cfg.embed = { ...cfg.embed, ...template };
    });
    return interaction.update(embedMenu(updated, interaction.user, interaction.client.user));
  }

  if (interaction.customId.startsWith("modal:embedBuilder:")) {
    const [, , field, ownerId] = interaction.customId.split(":");
    const session = updateEmbedSession(interaction.guild.id, ownerId, current => {
      if (field === "button") {
        const label = interaction.fields.getTextInputValue("label").trim();
        const url = interaction.fields.getTextInputValue("url").trim();
        if (/^https?:\/\//i.test(url)) {
          current.buttons = current.buttons || [];
          current.buttons = [...current.buttons, { label, url }].slice(0, 5);
        }
        return;
      }
      if (field === "field") {
        const name = embedText(interaction, interaction.fields.getTextInputValue("name"));
        const value = embedText(interaction, interaction.fields.getTextInputValue("value"));
        const inline = yesNo(interaction.fields.getTextInputValue("inline"));
        current.fields = current.fields || [];
        current.fields = [...current.fields, { name, value, inline }].slice(0, 25);
        return;
      }
      const value = ["title", "description", "footer", "author"].includes(field)
        ? embedText(interaction, interaction.fields.getTextInputValue("value"))
        : interaction.fields.getTextInputValue("value").trim();
      if (field === "color") current.color = normalizeColor(value, current.color);
      else current[field] = value || null;
    });
    if (!session) return interaction.reply({ content: "Sessão de embed expirada. Use o comando novamente.", flags: MessageFlags.Ephemeral });
    const page = field === "button" ? "buttons" : field === "field" ? "fields" : ["thumbnail", "image"].includes(field) ? "images" : ["footer", "author"].includes(field) ? "extras" : "content";
    return interaction.update(embedBuilderPanel(session, ownerId, page));
  }

  if (interaction.customId.startsWith("modal:embedEdit:")) {
    const ownerId = interaction.customId.split(":")[2];
    const session = updateEmbedSession(interaction.guild.id, ownerId, current => {
      current.title = embedText(interaction, interaction.fields.getTextInputValue("title")) || current.title;
      current.description = embedText(interaction, interaction.fields.getTextInputValue("description")) || current.description;
      current.color = normalizeColor(interaction.fields.getTextInputValue("color").trim(), current.color);
      current.image = interaction.fields.getTextInputValue("image").trim() || null;
      current.footer = interaction.fields.getTextInputValue("footer").trim() || null;
    });
    if (!session) return interaction.reply({ content: "Sessão de embed expirada. Use o comando novamente.", flags: MessageFlags.Ephemeral });
    return interaction.update(embedBuilderPanel(session, ownerId));
  }
}

async function promptTicketInput(interaction, type, content, data = {}) {
  const config = getGuildConfig(interaction.guild.id);
  const panelId = data.panelId || config.ticket.selectedPanelId;
  setUploadSession(interaction.guild.id, interaction.user.id, type, {
    ...data,
    panelId,
    channelId: interaction.channelId,
    messageId: interaction.message?.id || null
  });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  return interaction.editReply({ content });
}

function normalizeTicketEmbedItems(items) {
  return (items || [])
    .filter(item => item && typeof item === "object")
    .map((item, index) => ({
      ...item,
      id: item.id || `legacy_item_${index}`
    }));
}

function normalizeWhitelistEmbedItems(items) {
  return (items || [])
    .filter(item => item && typeof item === "object")
    .map((item, index) => ({
      ...item,
      id: item.id || `wl_legacy_${index}`
    }));
}

function parseImageLinks(value) {
  return String(value || "")
    .split(/[\n,]+/)
    .map(item => item.trim())
    .filter(item => /^https?:\/\/\S+/i.test(item))
    .slice(0, 10);
}

function parseUserId(value) {
  const match = String(value || "").match(/\d{17,20}/);
  return match?.[0] || null;
}

function makeBadgeId(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "badge";
}

function parseBadgeEmoji(value) {
  const raw = String(value || "").trim();
  const custom = raw.match(/^<(a?):([a-zA-Z0-9_]+):(\d{17,20})>$/);
  if (custom) {
    const animated = Boolean(custom[1]);
    const id = custom[3];
    return {
      type: "custom",
      url: `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "png"}?size=64&quality=lossless`
    };
  }
  return {
    type: "unicode",
    value: raw
  };
}

function buildDevBackup(guild, config) {
  const backup = config.security?.configBackups || {};
  const snapshot = backup.structureBackup || null;
  const snapshotAt = backup.structureBackupAt ? `<t:${Math.floor(Number(backup.structureBackupAt) / 1000)}:F>` : "`Nunca`";
  const rolesCount = Array.isArray(snapshot?.roles) ? snapshot.roles.length : 0;
  const channelsCount = Array.isArray(snapshot?.channels) ? snapshot.channels.length : 0;
  const emojisCount = Array.isArray(snapshot?.emojis) ? snapshot.emojis.length : 0;

  return new EmbedBuilder()
    .setTitle("Restaurar Servidor Dev")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      "Central de backup estrutural para salvar e reconstruir o servidor com segurança.",
      "",
      "Use `Salvar Backup` para atualizar o snapshot atual e `Restaurar Servidor` para aplicar uma cópia salva.",
      "",
      "**Resumo rápido**"
    ].join("\n"))
    .addFields(
      {
        name: "Estado",
        value: snapshot ? "🟢 Snapshot disponível" : "🔴 Nenhum snapshot salvo",
        inline: true
      },
      {
        name: "Último backup",
        value: snapshotAt,
        inline: true
      },
      {
        name: "Origem",
        value: backup.structureBackupGuildId ? `\`${backup.structureBackupGuildId}\`` : "`Não definido`",
        inline: true
      },
      {
        name: "Conteúdo salvo",
        value: [
          `Cargos: **${rolesCount}**`,
          `Canais: **${channelsCount}**`,
          `Emojis: **${emojisCount}**`
        ].join("\n"),
        inline: false
      },
      {
        name: "Aviso",
        value: "A restauração recria a estrutura principal do servidor. Use com cuidado e apenas quando precisar recuperar o ambiente.",
        inline: false
      }
    )
    .setFooter({ text: "Painel de restauração estrutural" })
    .setTimestamp();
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

function parseMoney(value) {
  const raw = String(value || "").replace(/[^\d,.-]/g, "");
  const normalized = raw.includes(",")
    ? raw.replace(/\./g, "").replace(",", ".")
    : raw;
  return Math.max(0, Number.parseFloat(normalized) || 0);
}

function defaultRegisterPages() {
  return {
    page1: [],
    page2: [],
    page3: [],
    page4: [],
    page5: [],
    notRegistered: [],
    registered: []
  };
}

function defaultRegisterEmbed(menuColor) {
  return {
    color: menuColor || "#2B6CFF",
    items: [{ id: "item_default", type: "text", title: "Registro | Ancer", description: "Registre-se para melhorar sua experiência no servidor" }]
  };
}

function defaultStaffScoreConfig(menuColor) {
  return {
    enabled: false,
    allowedRoleIds: [],
    logChannelId: null,
    options: {
      migration: false,
      recruitment: false,
      register: false,
      movCall: false
    },
    customAreas: [],
    rankEmbed: {
      title: "Título",
      description: "Todos os campos vazios não irão aparecer ao enviar a mensagem.",
      image: null,
      thumbnail: null,
      color: menuColor || "#2B6CFF"
    }
  };
}

function registerPageLabel(pageKey) {
  const map = {
    page1: "Página 1",
    page2: "Página 2",
    page3: "Página 3",
    page4: "Página 4",
    page5: "Página 5",
    notRegistered: "Página Não Registrado",
    registered: "Página Registrado"
  };
  return map[pageKey] || "Página";
}

function registerPageFlow(pages) {
  const order = ["page1", "page2", "page3", "page4", "page5", "notRegistered", "registered"];
  return order.filter(key => Array.isArray(pages?.[key]) && pages[key].length);
}

function registerProgressView(interaction, pages, pageIndex, selectedRoles) {
  const order = registerPageFlow(pages);
  if (!order.length) {
    return {
      content: "Nenhuma página de cargos foi configurada."
    };
  }
  const key = order[pageIndex] || order[0];
  const roles = pages[key] || [];
  const row = new ActionRowBuilder().addComponents(
    roles.slice(0, 4).map(roleId => new ButtonBuilder().setCustomId(`community:register:pick:${key}:${roleId}`).setLabel(interaction.guild.roles.cache.get(roleId)?.name?.slice(0, 80) || "Cargo").setStyle(ButtonStyle.Secondary))
  );
  const embed = new EmbedBuilder()
    .setColor(normalizeColor(getGuildConfig(interaction.guild.id).menuColor))
    .setTitle("Sistema de Registro - Ancer")
    .setDescription([
      `Membro: ${interaction.member?.displayName || interaction.user.username}`,
      `Usuário: ${interaction.user}`,
      selectedRoles?.length ? `Cargos Adicionados(s)\n${selectedRoles.map(id => `<@&${id}>`).join("\n")}` : null
    ].filter(Boolean).join("\n\n"))
    .setFooter({ text: `Página - [${pageIndex + 1}/${order.length}]` });
  return { embeds: [embed], components: [row] };
}

function parseMentionRoleIds(text) {
  return Array.from(String(text || "").matchAll(/<@&(\d{17,20})>/g)).map(match => match[1]);
}

function getSelectedSalesProduct(config) {
  const products = config.sales?.products || {};
  const id = config.sales?.selectedProductId && products[config.sales.selectedProductId]
    ? config.sales.selectedProductId
    : Object.keys(products)[0];
  return id ? products[id] : null;
}

function getMutableSelectedSalesProduct(config) {
  const products = config.sales?.products || {};
  const id = config.sales?.selectedProductId && products[config.sales.selectedProductId]
    ? config.sales.selectedProductId
    : Object.keys(products)[0];
  if (id) config.sales.selectedProductId = id;
  return id ? products[id] : null;
}

function ensureUniqueSalesProductLink(config) {
  const products = config.sales?.products || {};
  const currentId = config.sales?.selectedProductId;
  const current = currentId ? products[currentId] : null;
  if (!current?.salePanelId) return;

  for (const [id, product] of Object.entries(products)) {
    if (id === currentId) continue;
    if (current.saleOptionId) {
      if (product.saleOptionId === current.saleOptionId) product.saleOptionId = null;
      continue;
    }
    if (product.salePanelId === current.salePanelId && !product.saleOptionId) {
      product.salePanelId = null;
    }
  }
}

function saveSalesTicketConfig(guildId, mutator) {
  return saveSalesTicketWorkspace(saveGuildConfig, guildId, mutator);
}

function salesTicketConfigView(config) {
  return {
    ...config,
    ticket: config.sales?.ticket || {},
    ticketPanels: config.sales?.ticketPanels || {},
    tickets: config.sales?.tickets || {}
  };
}

function defaultProductSaleLogs(current = {}) {
  return {
    closeMode: current.closeMode || "archive",
    ticketMode: current.ticketMode || "category",
    openCategoryId: current.openCategoryId || null,
    closedCategoryId: current.closedCategoryId || null,
    logChannelId: current.logChannelId || null
  };
}

function formatCleanupTarget(guild, target) {
  const channel = guild.channels.cache.get(target.id);
  if (!channel) return `\`${target.id}\` (não encontrado)`;
  if (target.type === "category" || channel.type === ChannelType.GuildCategory) {
    return `Categoria: **${channel.name}** (\`${channel.id}\`)`;
  }
  if (target.type === "voice" || channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice) {
    return `Canal de voz: ${channel} (\`${channel.id}\`)`;
  }
  return `Canal: ${channel} (\`${channel.id}\`)`;
}

function formatTemplate(template, member) {
  return String(template || "Bem-vindo {member} ao {servername}!")
    .replaceAll("{member}", `${member}`)
    .replaceAll("{username}", member.user.username)
    .replaceAll("{servername}", member.guild.name);
}

function embedText(interaction, value) {
  return resolveGuildEmojiText(interaction.guild, String(value || "").trim());
}

function defaultTicketAutomaticMessage() {
  return {
    enabled: true,
    title: "Assistente Virtual da Nox",
    description: "Olá, sou o Assistente Virtual da Nox.\n\nTenho algumas perguntas para te fazer. Elas precisam ser respondidas para agilizar seu atendimento.",
    color: "#2B6CFF"
  };
}

function ensureCommunityConfig(cfg) {
  cfg.community = cfg.community || {};
  cfg.community.whitelist = cfg.community.whitelist || {
    enabled: true,
    mode: "default",
    channelId: null,
    ticketsChannelId: null,
    logChannelId: null,
    approvedRoleId: null,
    staffRoleIds: [],
    questions: [],
    selectedEmbedItemId: null,
    embed: {
      color: cfg.menuColor || "#2B6CFF",
      items: [{ id: "item_default", type: "text", title: "Verificação", description: "Clique no botão para iniciar a verificação." }]
    }
  };
  cfg.community.register = cfg.community.register || {
    enabled: true,
    mode: "manual",
    channelId: null,
    logChannelId: null,
    registrarRoleIds: [],
    leaderRoleId: null,
    selectedEmbedItemId: null,
    manual: {
      command: "xregistrar | xreg",
      pages: defaultRegisterPages()
    },
    auto: {
      pages: defaultRegisterPages(),
      embed: defaultRegisterEmbed(cfg.menuColor)
    }
  };
  cfg.community.suggestion = cfg.community.suggestion || { enabled: false, channelId: null, votes: {} };
  cfg.community.suggestion.votes = cfg.community.suggestion.votes || {};
  cfg.community.giveaway = cfg.community.giveaway || {
    enabled: false,
    durationSeconds: 0,
    winners: 0,
    channelId: null,
    fakeWinnerId: null,
    requiresVoice: false,
    requiresMessages: false,
    active: null,
    lastResult: null,
    embed: {
      title: "Título",
      description: "Todos os campos vazios não irão aparecer ao enviar a mensagem.",
      image: null,
      thumbnail: null,
      color: cfg.menuColor || "#2B6CFF"
    }
  };
  cfg.community.memberCounter = cfg.community.memberCounter || defaultMemberCounterConfig();
  cfg.community.memberCounter.emojis = normalizeMemberCounterEmojis(cfg.community.memberCounter.emojis);
  cfg.community.staffScore = cfg.community.staffScore || defaultStaffScoreConfig(cfg.menuColor);
  cfg.community.instagramVerification = cfg.community.instagramVerification || {
    channelId: null,
    verifiedRoleId: null,
    logChannelId: null,
    authorizedRoleIds: []
  };
  cfg.community.ranks = cfg.community.ranks || {};
  cfg.community.ranks.chat = cfg.community.ranks.chat || {
    enabled: false,
    channelIds: [],
    logChannelId: null,
    messagesPerLevel: 100,
    levelRoles: [],
    users: {}
  };
  cfg.community.ranks.call = cfg.community.ranks.call || {
    enabled: false,
    rankChannelId: null,
    logChannelId: null,
    resetDays: 60,
    topRoleId: null,
    users: {}
  };
  cfg.community.ranks.settings = cfg.community.ranks.settings || {
    enabled: true,
    mutedTimeCounts: false,
    categories: [],
    roleTimes: [],
    lastGlobalResetAt: null,
    doubleTime: "N/A"
  };
  cfg.community.ranks.userPanel = cfg.community.ranks.userPanel || {
    blockedUserIds: [],
    logChannelId: null
  };
  cfg.community.profileBadges = cfg.community.profileBadges || {
    enabled: false,
    definitions: [],
    assignments: {}
  };
  cfg.community.profileBadges.definitions = Array.isArray(cfg.community.profileBadges.definitions)
    ? cfg.community.profileBadges.definitions
    : [];
  cfg.community.profileBadges.assignments = cfg.community.profileBadges.assignments && typeof cfg.community.profileBadges.assignments === "object"
    ? cfg.community.profileBadges.assignments
    : {};
  cfg.community.ranks.levelUp = cfg.community.ranks.levelUp || {
    enabled: false,
    channelId: null,
    deleteAfterSeconds: 0,
    message: "Ei {member}, você subiu para o nível {level}!"
  };
}

function buildTopLines(store, metric) {
  const entries = Object.entries(store || {})
    .map(([userId, data]) => ({
      userId,
      value: Number(data?.[metric] || 0)
    }))
    .filter(item => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
  if (!entries.length) return ["Nenhum dado ainda."];
  return entries.map((item, index) => {
    if (metric === "seconds") return `${index + 1}. <@${item.userId}>\n Tempo: ${formatDuration(item.value)}`;
    return `${index + 1}. <@${item.userId}> - Mensagens: ${item.value}`;
  });
}

function buildCallRankingEmbed(guild, config, lines) {
  const embed = new EmbedBuilder()
    .setTitle(" Ranking de Tempo em Call")
    .setColor(normalizeColor(config.menuColor))
    .setDescription(lines.join("\n"))
    .setFooter({ text: `Atualizado em ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` });
  const thumb = guild?.iconURL?.({ size: 256 });
  if (thumb) embed.setThumbnail(thumb);
  return embed;
}

function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h} h ${m} m ${s} s`;
}

module.exports = {
  handleInteractionCreate
};
