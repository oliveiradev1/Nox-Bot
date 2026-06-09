const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField,
  StringSelectMenuBuilder
} = require("discord.js");
const { getDatabaseStatus, getGuildConfig, saveGuildConfig } = require("../database/guildStore");
const { mainMenu, communitySectionMenu, securityOptionMenu } = require("../ui/menus");
const {
  ticketButtonMenu,
  ticketEmbedConfigMenu,
  ticketImageMenu,
  ticketManageMenu,
  ticketSelectOptionMenu,
  salesTicketButtonMenu,
  salesTicketEmbedConfigMenu,
  salesTicketImageMenu,
  salesTicketManageMenu,
  salesTicketSelectOptionMenu
} = require("../ui/menus");
const { hasMenuAccess } = require("../utils/permissions");
const { normalizeColor, resolveGuildEmojiText } = require("../utils/discord");
const { guildEmbed, sendLog, userLogEmbed } = require("../utils/logs");
const { runMessageSecurity } = require("../systems/security/core");
const { getRecentErrors } = require("../systems/errorStore");
const { alertIncident, isTrustedActor } = require("../systems/security/ops");
const { getVoiceRankRuntime } = require("../events/handlers/voiceEvents");
const { buildProfileCard, buildProfileImageEditor, saveProfileBio, setProfileImageSlot } = require("../systems/profile");
const { getProfileEntry, saveProfileBadges } = require("../database/profileStore");
const {
  buildEmbedSessionState,
  createEmbedSession,
  createNewEmbedSession,
  embedBuilderPanel,
  embedEditorMessage,
  takeUploadSession,
  serializeEmbedSession,
  updateEmbedSession
} = require("../systems/embedEditor");
const {
  buildMemberCounterTopic,
  defaultMemberCounterConfig,
  normalizeMemberCounterEmojis,
  parseMemberCounterEmojiInput
} = require("../systems/community/memberCounter");
const { syncCommunityMemberCounter } = require("../systems/community/memberCounterSync");
const {
  defaultBlockedMessagesConfig,
  parseBlockedWordsInput,
  normalizeBlockedMessagesConfig,
  normalizeBlockedWords
  } = require("../systems/security/blockedMessages");

const DEV_USER_IDS = new Set([
  "846883751866400768",
  "330118907438301185",
  "880169129242407014"
]);
const commandRateMap = new Map();

async function refreshProfileBadgePanel(guild) {
  const config = getGuildConfig(guild.id);
  const panel = config.community?.profileBadges || {};
  const channelId = panel.panelChannelId;
  const messageId = panel.panelMessageId;
  if (!channelId || !messageId) return false;

  const channel = guild.channels.cache.get(channelId);
  if (!channel?.isTextBased?.()) return false;
  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) return false;
  await message.edit(communitySectionMenu(config, "profile_badges", null, guild.client.user)).catch(() => null);
  return true;
}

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

async function handleMessageCreate(message) {
  if (!message.guild || message.author.bot) return;
  const config = getGuildConfig(message.guild.id);
  const rawContent = message.content.trim();
  const lowerContent = rawContent.toLowerCase();
  const hasPrefix = message.content.startsWith(config.prefix);
  const [command] = hasPrefix ? message.content.slice(config.prefix.length).trim().split(/\s+/) : [];
  const cmd = command?.toLowerCase();

  if (isDevCommand(lowerContent, config.prefix)) {
    return handleDevCommand(message, config);
  }
  if (isChangelogCommand(lowerContent, config.prefix)) {
    return handleChangelogCommand(message, config);
  }

  const uploadSession = takeUploadSession(message.guild.id, message.author.id);
  if (uploadSession) {
    try {
    if (uploadSession.type?.startsWith("community:giveaway:")) {
      const text = message.content.trim();
      const lower = text.toLowerCase();
      if (lower === "cancelar") return message.reply("Operação cancelada.").catch(() => null);
      if (uploadSession.type === "community:giveaway:fake") {
        const updated = saveGuildConfig(message.guild.id, cfg => {
          cfg.community = cfg.community || {};
          cfg.community.giveaway = cfg.community.giveaway || {};
          cfg.community.giveaway.fakeWinnerId = lower === "desativar" ? null : (parseUserId(text) || cfg.community.giveaway.fakeWinnerId || null);
        });
        await refreshCommunityPanelFromSession(message, uploadSession, updated, "giveaway");
        return message.reply({ content: `Sorteio fake: ${updated.community?.giveaway?.fakeWinnerId ? "ativado" : "desativado"}.` }).catch(() => null);
      }
      if (uploadSession.type === "community:giveaway:winners") {
        const winners = Math.max(1, Math.min(20, Number.parseInt(text, 10) || 0));
        if (!winners) return message.reply("Número inválido.").catch(() => null);
        saveGuildConfig(message.guild.id, cfg => {
          cfg.community = cfg.community || {};
          cfg.community.giveaway = cfg.community.giveaway || {};
          cfg.community.giveaway.winners = winners;
        });
        await refreshCommunityPanelFromSession(message, uploadSession, getGuildConfig(message.guild.id), "giveaway");
        return message.reply(`Número de ganhadores definido: ${winners}.`).catch(() => null);
      }
      if (uploadSession.type === "community:giveaway:duration") {
        const durationSeconds = parseDurationToSeconds(text);
        if (!durationSeconds) return message.reply("Tempo inválido. Use exemplos como 10s, 10m, 10h ou 10d.").catch(() => null);
        saveGuildConfig(message.guild.id, cfg => {
          cfg.community = cfg.community || {};
          cfg.community.giveaway = cfg.community.giveaway || {};
          cfg.community.giveaway.durationSeconds = durationSeconds;
        });
        await refreshCommunityPanelFromSession(message, uploadSession, getGuildConfig(message.guild.id), "giveaway");
        return message.reply(`Duração definida: ${durationSeconds} segundos.`).catch(() => null);
      }
      if (uploadSession.type === "community:giveaway:channel") {
        const channelId = parseChannelId(text);
        if (!channelId) return message.reply("Canal inválido.").catch(() => null);
        saveGuildConfig(message.guild.id, cfg => {
          cfg.community = cfg.community || {};
          cfg.community.giveaway = cfg.community.giveaway || {};
          cfg.community.giveaway.channelId = channelId;
        });
        await refreshCommunityPanelFromSession(message, uploadSession, getGuildConfig(message.guild.id), "giveaway");
        return message.reply(`Canal do sorteio definido: <#${channelId}>`).catch(() => null);
      }
      return null;
    }
    if (uploadSession.type === "community:memberCounter:emojis") {
      const text = message.content.trim();
      const lower = text.toLowerCase();
      if (lower === "cancelar") return message.reply("Configuração de emojis cancelada.").catch(() => null);
      if (lower === "finalizar") return message.reply("Configuração de emojis finalizada.").catch(() => null);

      const parsed = parseMemberCounterEmojiInput(text);
      if (!parsed) {
        setUploadSession(message.guild.id, message.author.id, "community:memberCounter:emojis", uploadSession);
        return message.reply("Envie no chat a numeração e o emoji com espaço, exemplo: `0 😀`\nPara cancelar a operação digite: `cancelar`").catch(() => null);
      }

      const updated = saveGuildConfig(message.guild.id, cfg => {
        cfg.community = cfg.community || {};
        cfg.community.memberCounter = cfg.community.memberCounter || defaultMemberCounterConfig();
        cfg.community.memberCounter.emojis = normalizeMemberCounterEmojis(cfg.community.memberCounter.emojis);
        cfg.community.memberCounter.emojis[parsed.digit] = parsed.emoji;
      });
      await refreshCommunityPanelFromSession(message, uploadSession, updated, "memberCounter");
      await syncCommunityMemberCounter(message.guild);
      setUploadSession(message.guild.id, message.author.id, "community:memberCounter:emojis", uploadSession);
      return message.reply(`Emoji do número \`${parsed.digit}\` atualizado para ${parsed.emoji}.\nEnvie outro número ou digite \`finalizar\` para encerrar.`).catch(() => null);
    }
    if (uploadSession.type === "security:blockedMessages:addWords" || uploadSession.type === "security:blockedMessages:removeWords") {
      const text = message.content.trim();
      const lower = text.toLowerCase();
      if (lower === "cancelar") return message.reply("Operação cancelada.").catch(() => null);

      const words = parseBlockedWordsInput(text);
      if (!words.length) {
        setUploadSession(message.guild.id, message.author.id, uploadSession.type, uploadSession);
        return message.reply("Envie as palavras separadas por linha ou vírgula. Exemplo: `palavra 1, palavra 2`\nPara cancelar: `cancelar`").catch(() => null);
      }

      const currentWords = normalizeBlockedWords(getGuildConfig(message.guild.id).security?.blockMessages?.words || []);
      const nextWords = uploadSession.type === "security:blockedMessages:addWords"
        ? [...new Set([...currentWords, ...words])]
        : currentWords.filter(word => !new Set(words).has(word));
      if (nextWords.length > 3000) {
        return message.reply("Você atingiu o limite máximo de 3000 palavras proibidas. Remova algumas antes de adicionar novas.").catch(() => null);
      }

      const updated = saveGuildConfig(message.guild.id, cfg => {
        cfg.security = cfg.security || {};
        cfg.security.blockMessages = cfg.security.blockMessages || defaultBlockedMessagesConfig();
        cfg.security.blockMessages = normalizeBlockedMessagesConfig(cfg.security.blockMessages);
        cfg.security.blockMessages.words = nextWords;
        cfg.security.blockMessages.lastUpdatedAt = Date.now();
      });
      await refreshSecurityPanelFromSession(message, uploadSession, updated, "blockedMessages");
      setUploadSession(message.guild.id, message.author.id, uploadSession.type, uploadSession);
      const action = uploadSession.type === "security:blockedMessages:addWords" ? "adicionadas" : "removidas";
      return message.reply(`Palavras ${action}: **${words.length}**.`).catch(() => null);
    }
    if (uploadSession.type?.startsWith("profile:image:")) {
      const slot = uploadSession.type.split(":")[2];
      const attachment = message.attachments.first();
      const imageUrl = attachment ? getAttachmentImageUrl(attachment) : parseImageLinks(message.content.trim())[0] || null;
      if (!imageUrl) {
        setUploadSession(message.guild.id, message.author.id, uploadSession.type, uploadSession);
        return message.reply("Envie uma imagem válida como anexo ou cole um link de imagem direto.").catch(() => null);
      }

      await setProfileImageSlot(message.guild.id, message.author.id, slot, imageUrl);
      const refreshedMember = await message.guild.members.fetch(message.author.id).catch(() => message.member);
      const panelChannel = message.guild.channels.cache.get(uploadSession.panelChannelId || "");
      const panelMessage = panelChannel?.isTextBased?.()
        ? await panelChannel.messages.fetch(uploadSession.panelMessageId || "").catch(() => null)
        : null;
      if (panelMessage) {
        const panelPayload = await buildProfileImageEditor(message.guild, refreshedMember, config, message.author.id).catch(() => null);
        if (panelPayload) await panelMessage.edit(panelPayload).catch(() => null);
      }

      const label = slot === "bg" ? "fundo" : "card direito";
      return replyAndDelete(message, `Imagem do ${label} salva com sucesso. A prévia do perfil foi atualizada.`, 5_000);
    }
    if (uploadSession.type?.startsWith("ticket:")) {
      return handleTicketChatInput(message, uploadSession);
    }
    const attachment = message.attachments.first();
    const attachmentUrl = attachment ? getAttachmentImageUrl(attachment) : null;
    const directImageUrl = parseImageLinks(message.content.trim())[0] || null;
    const mediaUrl = attachmentUrl || directImageUrl;
    if (!mediaUrl) {
      return message.reply("Envie uma imagem anexada ou cole um link direto de imagem/GIF para aplicar essa personalização.").catch(() => null);
    }
    if (uploadSession.type === "embedImage" || uploadSession.type === "embedThumbnail") {
      const field = uploadSession.type === "embedImage" ? "image" : "thumbnail";
      const session = updateEmbedSession(message.guild.id, message.author.id, current => {
        current[field] = mediaUrl;
      });
      if (!session) return message.reply("Sessão de embed expirada. Use o comando novamente.").catch(() => null);
      return message.reply({ content: "Imagem salva na embed.", ...embedBuilderPanel(session, message.author.id, uploadSession.page || "images") }).catch(() => null);
    }
    if (uploadSession.type === "avatar") {
      await message.client.user.setAvatar(mediaUrl).catch(() => null);
      return message.reply("Icon do bot atualizado com o arquivo enviado.").catch(() => null);
    }
    if (uploadSession.type === "banner" && typeof message.client.user.setBanner === "function") {
      await message.client.user.setBanner(mediaUrl).catch(() => null);
      return message.reply("Banner do bot atualizado com o arquivo enviado.").catch(() => null);
    }
    if (uploadSession.type === "welcomeImage") {
      const updated = saveGuildConfig(message.guild.id, cfg => {
        cfg.welcome.image = mediaUrl;
      });
      const { serverSectionMenu } = require("../ui/menus");
      return message.reply({ content: "Imagem de boas-vindas salva.", ...serverSectionMenu(updated, "welcome") }).catch(() => null);
    }
    return message.reply("Não consegui aplicar esse arquivo. Verifique se o bot tem suporte a banner.").catch(() => null);
    } finally {
      await message.delete().catch(() => null);
    }
  }

  await maybeNotifyAfkMentions(message, config);
  await maybeClearAfkOnReturn(message, config, cmd, hasPrefix);

  await runMessageSecurity(message, config);
  if (!hasPrefix) return;

  const [, subcommand] = message.content.slice(config.prefix.length).trim().split(/\s+/);
  if (isBlockedByEmergencyMode(config, cmd, message.author.id)) {
    return message.reply("Modo emergência ativo: comandos sensíveis temporariamente bloqueados.").catch(() => null);
  }
  if (await hitSensitiveCommandRateLimit(message, config, cmd)) return;

  if (cmd === "afk") {
    const reasonRaw = message.content.slice(config.prefix.length).trim().split(/\s+/).slice(1).join(" ").trim();
    const reason = reasonRaw || "Estou AFK no momento.";
    saveGuildConfig(message.guild.id, cfg => {
      cfg.afk = cfg.afk || { users: {} };
      cfg.afk.users = cfg.afk.users || {};
      cfg.afk.users[message.author.id] = {
        reason: reason.slice(0, 200),
        since: Date.now()
      };
    });
    await message.delete().catch(() => null);
    return message.channel.send(`${message.author}, seu AFK foi setado como: \`${reason.slice(0, 200)}\``).catch(() => null);
  }

  if (cmd === "menu") {
    if (!hasMenuAccess(message.member)) {
      return message.reply(`${message.member}, você não tem acesso ao painel. Peça para alguém que tenha permissão liberar você com \`${config.prefix}perm add @usuário\`.`).catch(() => null);
    }
    const panelMessage = await message.reply(mainMenu(config, message.author, message.client.user)).catch(() => null);
    await message.delete().catch(() => null);
    return panelMessage;
  }

  if (cmd === "help") {
    return message.reply({ embeds: [helpEmbed(message, config)] }).catch(() => null);
  }

  if (cmd === "addbadge" || cmd === "removerbadge") {
    if (!hasMenuAccess(message.member)) {
      return message.reply(`${message.member}, você não tem acesso ao painel. Peça para alguém que tenha permissão liberar você com \`${config.prefix}perm add @usuário\`.`).catch(() => null);
    }

    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const targetId = message.mentions.users.first()?.id || parseUserId(args[1]);
    const badgeTokens = args.slice(2);
    const badgeName = normalizeBadgeNameFromArgs(badgeTokens);
    const badgeId = normalizeBadgeId(badgeName);

    if (!targetId || !badgeId) {
      return message.reply(`Use: \`${config.prefix}${cmd} @usuário id nome_da_badge\``).catch(() => null);
    }

    const badgeConfig = config.community?.profileBadges || {};
    const definitions = Array.isArray(badgeConfig.definitions) ? badgeConfig.definitions : [];
    const definition = definitions.find(def => matchesBadgeDefinition(def, badgeId, badgeName));
    if (!definition) {
      return message.reply(`Não encontrei a badge \`${badgeName}\`. Confira o ID ou o nome cadastrado no painel de badges.`).catch(() => null);
    }

    const profile = await getProfileEntry(message.guild.id, targetId).catch(() => ({}));
    const currentIds = Array.isArray(profile?.badgeIds) ? profile.badgeIds : [];
    const nextIds = cmd === "addbadge"
      ? [...new Set([...currentIds, definition.id])]
      : currentIds.filter(id => String(id || "").trim() !== String(definition.id || "").trim());

    await saveProfileBadges(message.guild.id, targetId, nextIds).catch(() => null);
    saveGuildConfig(message.guild.id, cfg => {
      cfg.community = cfg.community || {};
      cfg.community.profileBadges = cfg.community.profileBadges || { enabled: false, definitions: [], assignments: {} };
      cfg.community.profileBadges.assignments = cfg.community.profileBadges.assignments || {};
      const holders = new Set(cfg.community.profileBadges.assignments[definition.id] || []);
      if (cmd === "addbadge") holders.add(targetId);
      else holders.delete(targetId);
      cfg.community.profileBadges.assignments[definition.id] = [...holders];
    });
    await refreshProfileBadgePanel(message.guild);

    const actionText = cmd === "addbadge" ? "adicionada" : "removida";
    return message.reply(`Badge **${definition.name || definition.id}** ${actionText} de <@${targetId}>.`).catch(() => null);
  }

  if (cmd === "rank") {
    const targetId = message.mentions.users.first()?.id || parseUserId(message.content.slice(config.prefix.length).trim().split(/\s+/)[1]) || message.author.id;
    const targetUser = await message.client.users.fetch(targetId).catch(() => null) || message.author;
    const chatMessages = Number(config.community?.ranks?.chat?.users?.[targetId]?.messages || 0);
    const botName = message.client.user?.username || "Nox Tweaks";
    const chatEnabled = Boolean(config.community?.ranks?.chat?.enabled);
    const lines = [];

    if (chatEnabled) lines.push(`O usuário enviou \`${chatMessages}\` mensagens.`);
    else lines.push("(o sistema de rank chat ainda não foi ativado)");

    const embed = new EmbedBuilder()
      .setColor(normalizeColor(config.menuColor))
      .setAuthor({
        name: targetUser.username,
        iconURL: targetUser.displayAvatarURL?.({ size: 128 }) || null
      })
      .setDescription([
        ...lines,
        "",
        `*Sistema Rank - ${botName}*`
      ].join("\n"));
    return replyAndDelete(message, { embeds: [embed] }, 15_000);
  }

  if (cmd === "tempo") {
    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const targetId = message.mentions.users.first()?.id || parseUserId(args[1]) || message.author.id;
    const targetUser = await message.client.users.fetch(targetId).catch(() => null) || message.author;
    const callEnabled = Boolean(config.community?.ranks?.call?.enabled);
    const botName = message.client.user?.username || "Nox Tweaks";
    const persistedSeconds = Number(config.community?.ranks?.call?.users?.[targetId]?.seconds || 0);
    const rankingPosition = getRankPosition(config.community?.ranks?.call?.users || {}, targetId, "seconds");
    const runtime = getVoiceRankRuntime(message.guild.id, targetId);
    const member = await message.guild.members.fetch(targetId).catch(() => null);
    const connectedChannel = member?.voice?.channel || null;
    const settings = config.community?.ranks?.settings || {};
    const allowedRoleIds = (settings.roleTimes || []).map(item => item?.roleId).filter(Boolean);
    const hasAllowedRole = !allowedRoleIds.length || Boolean(member?.roles?.cache?.some?.(role => allowedRoleIds.includes(role.id)));
    const allowedScopes = settings.categories || [];
    const inAllowedCall = !allowedScopes.length || (connectedChannel && (allowedScopes.includes(connectedChannel.id) || (connectedChannel.parentId ? allowedScopes.includes(connectedChannel.parentId) : false)));
    const eligibleNow = Boolean(connectedChannel && hasAllowedRole && inAllowedCall);
    const totalSeconds = persistedSeconds + (eligibleNow ? runtime.cacheSeconds : 0);

    const lines = [];
    if (!callEnabled) {
      lines.push("(o sistema de rank call ainda não foi ativado)");
    } else {
      lines.push("**Ranking:**");
      lines.push(rankingPosition ? `#${rankingPosition}` : "Sem posição no ranking");
      lines.push("");
      lines.push(`**Tempo Total:**\n${formatRankDuration(totalSeconds)}`);
      lines.push("");
      lines.push(`**Tempo da Call Atual:**\n${formatRankDuration(eligibleNow ? runtime.sessionSeconds : 0)}`);
      lines.push("");
      lines.push(`| **Call atual:** ${connectedChannel || "Nao esta em uma call"}`);
    }
    lines.push("");
    lines.push(`*Sistema Rank - ${botName}*`);

    const plainText = [
      `Tempo em call de: ${targetUser.username}`,
      ...lines
    ].join("\n");
    const embed = new EmbedBuilder()
      .setColor(normalizeColor(config.menuColor))
      .setAuthor({
        name: `Tempo em call de: ${targetUser.username}`,
        iconURL: targetUser.displayAvatarURL?.({ size: 128 }) || null
      })
      .setDescription(lines.join("\n"))
      .setThumbnail(targetUser.displayAvatarURL?.({ size: 256 }) || null);

    const botMember = message.guild.members.me;
    const canUseEmbeds = Boolean(botMember?.permissionsIn?.(message.channel)?.has?.(PermissionsBitField.Flags.EmbedLinks));
    if (!canUseEmbeds) {
      const sent = await sendTemporaryMessage(message.channel, { content: plainText }, 15_000);
      setTimeout(() => message.delete().catch(() => null), 3000);
      return sent;
    }
    const sent = await sendTemporaryMessage(message.channel, { embeds: [embed] }, 15_000);
    setTimeout(() => message.delete().catch(() => null), 3000);
    return sent;
  }

  if (cmd === "perfil" || cmd === "profile") {
    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const subcommand = (args[1] || "").toLowerCase();

    if (subcommand === "bio") {
      const bioText = args.slice(2).join(" ").trim();
      if (!bioText) {
        return message.reply(`Use: \`${config.prefix}perfil bio <sua bio>\` ou \`${config.prefix}perfil bio limpar\``).catch(() => null);
      }
      const normalized = bioText.toLowerCase();
      if (["limpar", "clear", "apagar", "remove", "remover"].includes(normalized)) {
        await saveProfileBio(message.guild.id, message.author.id, null);
        const sent = await sendTemporaryMessage(message.channel, { content: `${message.author}, sua bio foi removida.` }, 10_000);
        setTimeout(() => message.delete().catch(() => null), 3000);
        return sent;
      }

      const bio = bioText.slice(0, 300);
      await saveProfileBio(message.guild.id, message.author.id, bio);
      const sent = await sendTemporaryMessage(message.channel, { content: `${message.author}, sua bio foi atualizada.` }, 10_000);
      setTimeout(() => message.delete().catch(() => null), 3000);
      return sent;
    }

    if (subcommand === "image") {
      const payload = await buildProfileImageEditor(message.guild, message.member, config, message.author.id);
      if (!payload) {
        const sent = await sendTemporaryMessage(message.channel, { content: "Não consegui abrir o editor de imagem do perfil agora." }, 10_000);
        setTimeout(() => message.delete().catch(() => null), 3000);
        return sent;
      }

      const sent = await message.reply(payload).catch(() => null);
      setTimeout(() => message.delete().catch(() => null), 3000);
      return sent;
    }

    const targetId = message.mentions.users.first()?.id || parseUserId(args[1]) || message.author.id;
    const member = await message.guild.members.fetch(targetId).catch(() => null);
    if (!member) {
      const sent = await sendTemporaryMessage(message.channel, { content: "Usuário não encontrado no servidor." }, 10_000);
      setTimeout(() => message.delete().catch(() => null), 3000);
      return sent;
    }

    const payload = await buildProfileCard(message.guild, member, config, message.author.id);
    if (!payload) {
      const sent = await sendTemporaryMessage(message.channel, { content: "Não consegui montar este perfil agora." }, 10_000);
      setTimeout(() => message.delete().catch(() => null), 3000);
      return sent;
    }

    const sent = await sendTemporaryMessage(message.channel, payload, 180_000);
    setTimeout(() => message.delete().catch(() => null), 3000);
    return sent;
  }

  if (cmd === "ban") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return message.reply("Você precisa da permissão de banir membros.").catch(() => null);
    }
    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const targetId = message.mentions.users.first()?.id || parseUserId(args[1]);
    if (!targetId) return message.reply(`Use: \`${config.prefix}ban @usuário|id [descrição]\``).catch(() => null);
    if (targetId === message.author.id) return message.reply("Você não pode se banir.").catch(() => null);
    const member = await message.guild.members.fetch(targetId).catch(() => null);
    if (!member) return message.reply("Usuário não encontrado no servidor.").catch(() => null);
    if (!member.bannable) return message.reply("Não consigo banir este usuário (cargo/permissão).").catch(() => null);
    const reason = args.slice(2).join(" ").trim();
    const banReason = reason || `Banido por ${message.author.tag}`;
    await member.ban({ reason: banReason }).catch(() => null);
    const embed = new EmbedBuilder()
      .setTitle("Usuário banido")
      .setColor(0xff4d4f)
      .setDescription([
        `Administrador: ${message.member}`,
        `Usuário: <@${targetId}>`,
        `Descrição: ${reason ? `\`${reason.slice(0, 500)}\`` : "`Não informada`"}`
      ].join("\n"))
      .setThumbnail(message.client.user.displayAvatarURL({ size: 256 }))
      .setTimestamp();
    await sendLog(message.guild, "ban", userLogEmbed("Banimento executado", message.member || message.author, [
      `Alvo: <@${targetId}>`,
      `Descrição: ${reason ? `\`${reason.slice(0, 500)}\`` : "`Não informada`"}`
    ], config.menuColor));
    const sent = await replyAndDelete(message, { embeds: [embed] }, 10_000);
    await message.delete().catch(() => null);
    return sent;
  }

  if (cmd === "unban") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers)) {
      return message.reply("Você precisa da permissão de banir membros.").catch(() => null);
    }
    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const targetId = message.mentions.users.first()?.id || parseUserId(args[1]);
    if (!targetId) return message.reply(`Use: \`${config.prefix}unban @usuário|id\``).catch(() => null);
    await message.guild.members.unban(targetId, `Desbanido por ${message.author.tag}`).catch(() => null);
    await sendLog(message.guild, "unban", userLogEmbed("Desbanimento executado", message.member || message.author, [
      `Alvo: <@${targetId}>`
    ], config.menuColor));
    const sent = await replyAndDelete(message, {
      embeds: [new EmbedBuilder()
        .setTitle("Usuário desbanido")
        .setColor(0x22c55e)
        .setDescription(`Administrador: ${message.member}\nUsuário: <@${targetId}>`)
        .setThumbnail(message.client.user.displayAvatarURL({ size: 256 }))
        .setTimestamp()]
    }, 10_000);
    await message.delete().catch(() => null);
    return sent;
  }

  if (cmd === "mute") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
      return message.reply("Você precisa da permissão de moderar membros.").catch(() => null);
    }
    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const targetId = message.mentions.users.first()?.id || parseUserId(args[1]);
    const durationText = String(args[2] || "").toLowerCase();
    const durationSeconds = parseDurationToSeconds(durationText);
    if (!targetId || !durationSeconds) {
      return message.reply(`Use: \`${config.prefix}mute @usuário|id <tempo>\` (ex: 10s, 5m, 1h, 1d)`).catch(() => null);
    }
    if (targetId === message.author.id) return message.reply("Você não pode se mutar.").catch(() => null);
    const member = await message.guild.members.fetch(targetId).catch(() => null);
    if (!member) return message.reply("Usuário não encontrado no servidor.").catch(() => null);
    await member.timeout(durationSeconds * 1000, `Mutado por ${message.author.tag}`).catch(() => null);
    const embed = new EmbedBuilder()
      .setTitle("Usuário mutado")
      .setColor(0xffb020)
      .setDescription([
        `Administrador: ${message.member}`,
        `Usuário: ${member}`,
        `Tempo: \`${durationText}\``
      ].join("\n"))
      .setThumbnail(message.client.user.displayAvatarURL({ size: 256 }))
      .setTimestamp();
    await sendLog(message.guild, "muteText", userLogEmbed("Mute aplicado", message.member || message.author, [
      `Alvo: <@${targetId}>`,
      `Tempo: \`${durationText}\``,
      "Ação: **timeout aplicado**"
    ], config.menuColor));
    await sendLog(message.guild, "muteVoice", userLogEmbed("Mute aplicado", message.member || message.author, [
      `Alvo: <@${targetId}>`,
      `Tempo: \`${durationText}\``,
      "Ação: **timeout aplicado**"
    ], config.menuColor));
    const sent = await replyAndDelete(message, { embeds: [embed] }, 5_000);
    await message.delete().catch(() => null);
    return sent;
  }

  if (cmd === "unmute") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) {
      return message.reply("Você precisa da permissão de moderar membros.").catch(() => null);
    }
    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const targetId = message.mentions.users.first()?.id || parseUserId(args[1]);
    if (!targetId) return message.reply(`Use: \`${config.prefix}unmute @usuário|id\``).catch(() => null);
    const member = await message.guild.members.fetch(targetId).catch(() => null);
    if (!member) return message.reply("Usuário não encontrado no servidor.").catch(() => null);
    await member.timeout(null, `Unmute por ${message.author.tag}`).catch(() => null);
    const embed = new EmbedBuilder()
      .setTitle("Mute removido")
      .setColor(0x22c55e)
      .setDescription([
        `Administrador: ${message.member}`,
        `Usuário: ${member}`
      ].join("\n"))
      .setThumbnail(message.client.user.displayAvatarURL({ size: 256 }))
      .setTimestamp();
    await sendLog(message.guild, "muteText", userLogEmbed("Unmute aplicado", message.member || message.author, [
      `Alvo: <@${targetId}>`,
      "Ação: **timeout removido**"
    ], config.menuColor));
    await sendLog(message.guild, "muteVoice", userLogEmbed("Unmute aplicado", message.member || message.author, [
      `Alvo: <@${targetId}>`,
      "Ação: **timeout removido**"
    ], config.menuColor));
    const sent = await replyAndDelete(message, { embeds: [embed] }, 5_000);
    await message.delete().catch(() => null);
    return sent;
  }

  if (cmd === "bot-call") {
    if (!hasMenuAccess(message.member)) {
      return message.reply(`${message.member}, você não tem acesso ao painel. Peça para alguém que tenha permissão liberar você com \`${config.prefix}perm add @usuário\`.`).catch(() => null);
    }

    return message.reply(callPanel(message.guild, config)).catch(() => null);
  }

  if (cmd === "site") {
    const embed = new EmbedBuilder()
      .setTitle("Nox Tweaks")
      .setDescription([
        "Acesse o site oficial da Nox Tweaks pelo botão abaixo.",
        "Produtos, suporte e novidades ficam centralizados por lá."
      ].join("\n"))
      .setColor(config.menuColor)
      .setThumbnail(message.client.user.displayAvatarURL({ size: 256 }))
      .setFooter({ text: "Nox Tweaks" })
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("Abrir Site")
        .setStyle(ButtonStyle.Link)
        .setURL("https://www.noxtweaks.com/")
    );

    return message.reply({ embeds: [embed], components: [row] }).catch(() => null);
  }

  if (cmd === "addemoji") {
    if (!hasMenuAccess(message.member)) {
      return message.reply(`${message.member}, você não tem acesso ao painel. Peça para alguém que tenha permissão liberar você com \`${config.prefix}perm add @usuário\`.`).catch(() => null);
    }

    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageGuildExpressions)) {
      return message.reply("Você precisa da permissão Gerenciar Expressões para adicionar emojis.").catch(() => null);
    }

    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);
    const emojiInputs = collectEmojiInputs(message, args.slice(1)).slice(0, 10);
    if (!emojiInputs.length) {
      return message.reply(`Use: \`${config.prefix}addemoji <emoji_ou_url...> [nome]\` ou envie até 10 imagens anexadas.`).catch(() => null);
    }

    const singleCustomName = emojiInputs.length === 1 ? args[2] : null;
    const results = [];
    for (const [index, input] of emojiInputs.entries()) {
      const name = uniqueEmojiName(message.guild, singleCustomName || input.name || `emoji_${index + 1}`, index);
      const created = await message.guild.emojis.create({ attachment: input.url, name }).catch(error => ({ error }));
      results.push({ input, name, created });
    }

    const success = results.filter(item => !item.created?.error);
    const failed = results.filter(item => item.created?.error);
    const lines = [
      success.length ? `Adicionados (${success.length}): ${success.map(item => `${item.created}`).join(" ")}` : null,
      failed.length ? `Falharam (${failed.length}): ${failed.map(item => `\`${item.name}\` (${item.created.error.message})`).join(", ")}` : null
    ].filter(Boolean);

    return message.reply(lines.join("\n").slice(0, 1900)).catch(() => null);
  }

  if (cmd === "embed") {
    if (!hasMenuAccess(message.member)) {
      return message.reply(`${message.member}, você não tem acesso ao painel. Peça para alguém que tenha permissão liberar você com \`${config.prefix}perm add @usuário\`.`).catch(() => null);
    }

    const args = message.content.slice(config.prefix.length).trim().split(/\s+/);

    if (!subcommand) {
      return message.reply(embedUsage(message, config)).catch(() => null);
    }

    if (subcommand !== "editar") {
      const channel = parseTextChannel(message, subcommand);
      if (!channel) return message.reply(embedUsage(message, config)).catch(() => null);
      const session = createNewEmbedSession(message.guild.id, message.author.id, channel.id);
      return message.reply(embedBuilderPanel(session, message.author.id)).catch(() => null);
    }

    const messageId = args[2];
    if (!messageId) {
      return message.reply(embedUsage(message, config)).catch(() => null);
    }

    const targetMessage = await findMessageById(message.guild, messageId);
    const targetEmbed = targetMessage?.embeds?.[0];
    if (!targetMessage || !targetEmbed) {
      return message.reply("Não encontrei uma mensagem com embed nos canais que consigo acessar.").catch(() => null);
    }

    const session = createEmbedSession(message.guild.id, message.author.id, targetMessage.channel.id, targetMessage.id, targetEmbed);
    saveEmbedMessageSnapshot(message.guild.id, session, { channelId: targetMessage.channel.id, messageId: targetMessage.id });
    return message.reply(embedBuilderPanel(session, message.author.id)).catch(() => null);
  }

  if (cmd === "perm") {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator) && message.guild.ownerId !== message.author.id) {
      return message.reply("Apenas administradores podem gerenciar permissões do menu.").catch(() => null);
    }

    const user = message.mentions.users.first();
    if (subcommand === "add" && user) {
      saveGuildConfig(message.guild.id, cfg => {
        if (!cfg.menuUsers.includes(user.id)) cfg.menuUsers.push(user.id);
      });
      return message.reply(`${user} agora pode usar o menu.`).catch(() => null);
    }

    if (subcommand === "remove" && user) {
      saveGuildConfig(message.guild.id, cfg => {
        cfg.menuUsers = cfg.menuUsers.filter(id => id !== user.id);
      });
      return message.reply(`${user} perdeu o acesso ao menu.`).catch(() => null);
    }

    if (subcommand === "list") {
      const list = config.menuUsers.map(id => `<@${id}>`).join("\n") || "Nenhum usuário liberado.";
      return message.reply({ embeds: [guildEmbed(message.guild, "Usuários com acesso ao menu", list)] }).catch(() => null);
    }

    return message.reply(`Use: \`${config.prefix}perm add @usuário\`, \`${config.prefix}perm remove @usuário\` ou \`${config.prefix}perm list\`.`).catch(() => null);
  }
}

function isBlockedByEmergencyMode(config, cmd, userId) {
  const emergency = config.security?.emergencyMode;
  if (!emergency?.enabled) return false;
  if ((config.security?.trustedUserIds || []).includes(userId)) return false;
  const blocked = new Set(["embed", "menu", "bot-call", "addemoji", "addbadge", "removerbadge", "perm", "dev"]);
  return blocked.has(cmd);
}

async function hitSensitiveCommandRateLimit(message, config, cmd) {
  const limiter = config.security?.commandRateLimit || {};
  if (!config.security?.enabled || !limiter.enabled) return false;
  if (message.member.permissions.has(PermissionsBitField.Flags.ManageGuild)) return false;
  if (isTrustedActor(config, message.author.id, false)) return false;

  const sensitive = new Set(["menu", "embed", "addemoji", "addbadge", "removerbadge", "perm", "bot-call", "dev"]);
  if (!sensitive.has(cmd)) return false;

  const limit = Math.max(2, Number(limiter.limit) || 4);
  const windowMs = Math.max(2, Number(limiter.windowSeconds) || 10) * 1000;
  const key = `${message.guild.id}:${message.author.id}:cmd`;
  const now = Date.now();
  const recent = (commandRateMap.get(key) || []).filter(ts => now - ts < windowMs);
  recent.push(now);
  commandRateMap.set(key, recent);

  if (recent.length < limit) return false;
  commandRateMap.set(key, []);
  await alertIncident(message.guild, "Rate-limit de comando sensivel", [
    `Usuário: <@${message.author.id}>`,
    `Comando: \`${cmd}\``,
    `Limite: ${limit}/${Math.floor(windowMs / 1000)}s`
  ]);
  await message.member.timeout(Math.max(5, Number(config.security?.timeoutSeconds) || 60) * 1000, "Rate-limit de comandos sensíveis").catch(() => null);
  await message.reply("Comandos sensíveis em excesso detectados. Você foi temporariamente limitado.").catch(() => null);
  return true;
}

async function handleDevCommand(message, config) {
  await message.delete().catch(() => null);

  if (!isDevUser(message)) {
    await message.author.send([
      "Comando dev negado.",
      `ID que o bot recebeu: \`${message.author.id}\``,
      "Esse ID não está na lista interna de devs autorizados."
    ].join("\n")).catch(() => null);
    return;
  }

  const database = await getDatabaseStatus();
  const panel = buildDevPanel(message.guild, config, {
    database,
    requester: message.author,
    botUser: message.client.user,
    current: "inicio"
  });

  let sent = null;
  try {
    sent = await message.author.send(panel);
  } catch (error) {
    console.error("Falha ao enviar painel dev por DM:", error?.message || error);
  }
  if (!sent) {
    const warning = await message.channel.send(`${message.author}, não consegui enviar o painel por DM. Verifique se suas mensagens privadas estão abertas e tente \`dev\` de novo.`).catch(() => null);
    if (warning) setTimeout(() => warning.delete().catch(() => null), 8000);
  }
}

async function handleChangelogCommand(message, config) {
  await message.delete().catch(() => null);

  if (!isDevUser(message)) {
    await message.author.send([
      "Comando changelog negado.",
      `ID que o bot recebeu: \`${message.author.id}\``,
      "Esse ID não está na lista interna de devs autorizados."
    ].join("\n")).catch(() => null);
    return;
  }

  const session = createNewEmbedSession(message.guild.id, message.author.id, message.channelId);
  updateEmbedSession(message.guild.id, message.author.id, current => {
    current.title = "Changelog";
    current.description = "Descreva aqui as mudanças desta atualização.";
    current.color = normalizeColor(config.menuColor || "#2B6CFF");
    current.changelogMode = true;
  });
  return message.channel.send(embedBuilderPanel(session, message.author.id)).catch(() => null);
}

function buildDevPanel(guild, config, options = {}) {
  const embed = buildDevHomeEmbed(guild, config, options);
  return {
    embeds: [embed, devSupportEmbed(guild, config)],
    components: devPanelComponents(guild.id, options.current || "inicio")
  };
}

function buildDevBackupEmbed(guild, config) {
  const backup = config.security?.configBackups || {};
  const snapshot = backup.structureBackup || null;
  const snapshotAt = backup.structureBackupAt ? `<t:${Math.floor(Number(backup.structureBackupAt) / 1000)}:F>` : "`Nunca`";
  const rolesCount = Array.isArray(snapshot?.roles) ? snapshot.roles.length : 0;
  const channelsCount = Array.isArray(snapshot?.channels) ? snapshot.channels.length : 0;
  const emojisCount = Array.isArray(snapshot?.emojis) ? snapshot.emojis.length : 0;

  return new EmbedBuilder()
    .setTitle("Painel Dev - Restaurar Servidor")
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

function buildDevHomeEmbed(guild, config, options = {}) {
  const database = options.database || { online: false, type: process.env.MONGO_URI ? "MongoDB" : "JSON local", pingMs: null, error: null };
  const client = guild.client;
  const menuUsers = config.menuUsers || [];
  const uptime = formatDuration(process.uptime() * 1000);
  const memoryMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const invalid = findInvalidConfig(guild, config);
  const recentErrors = getRecentErrors(3);
  const tickets = Object.values(config.tickets || {});
  const openTickets = tickets.filter(ticket => ticket?.open).length;
  const databaseLine = database.online
    ? `${database.type} online${database.pingMs !== null ? ` (${database.pingMs}ms)` : ""}`
    : `${database.type} offline${database.error ? `: ${database.error}` : ""}`;
  const maintenance = config.dev?.maintenance || { enabled: false };

  return new EmbedBuilder()
    .setTitle("Painel Dev")
    .setColor(config.menuColor || "#2B6CFF")
    .setThumbnail((options.botUser || client.user)?.displayAvatarURL({ size: 256 }))
    .setDescription([
      options.requester ? `Solicitado por: ${options.requester}` : null,
      "Central interna de manutenção para revisar saúde, permissões, tickets e estado geral do bot.",
      "",
      invalid.length ? `Atenção: **${invalid.length}** ponto(s) precisam de revisão.` : "Checklist básico OK."
    ].filter(Boolean).join("\n"))
    .addFields(
      { name: "📊 Bot", value: [
        `Ping WS: **${Math.round(client.ws.ping)}ms**`,
        `Uptime: **${uptime}**`,
        `Memória: **${memoryMb} MB**`,
        `Servidores: **${client.guilds.cache.size}**`
      ].join("\n"), inline: true },
      { name: "🗄️ Banco de dados", value: databaseLine, inline: true },
      { name: "🏠 Servidor", value: [
        `Nome: **${guild.name}**`,
        `Membros: **${guild.memberCount ?? "N/A"}**`,
        `Canais: **${guild.channels.cache.size}**`,
        `Tickets abertos: **${openTickets}**`
      ].join("\n"), inline: false },
      { name: "👥 Menu", value: [
        `Membros adicionados: **${menuUsers.length}**`,
        menuUsers.length ? menuUsers.map(id => `<@${id}>`).slice(0, 20).join("\n") : "Nenhum usuário liberado."
      ].join("\n"), inline: false },
      { name: "⚙️ Ambiente", value: [
        `Node: **${process.version}**`,
        `Plataforma: **${process.platform}**`,
        `PID: **${process.pid}**`,
        `Armazenamento: **${process.env.MONGO_URI ? "MongoDB" : "JSON local"}**`
      ].join("\n").slice(0, 1024), inline: false }
    )
    .addFields({
      name: "🛡️ Manutenção",
      value: maintenance.enabled
        ? `ATIVA por <@${maintenance.updatedBy || "desconhecido"}>\nMotivo: ${maintenance.reason || "Não informado"}`
        : "Desativada",
      inline: false
    })
    .addFields({ name: "⚠️ Erros recentes", value: recentErrors.length ? recentErrors.map(error => `- ${error.source}: ${error.message}`).join("\n").slice(0, 700) : "Nenhum erro registrado.", inline: false })
    .setFooter({ text: `Node ${process.version} • Painel dev` })
    .setTimestamp();
}

function devPanelComponents(guildId, current = "inicio") {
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
          { label: "Últimos Erros", value: "errors", default: current === "errors" },
          { label: "Manutenção", value: "maintenance", default: current === "maintenance" },
          { label: "Restaurar Servidor", value: "backup", default: current === "backup" },
          { label: "Configurações", value: "config", default: current === "config" },
          { label: "Exportar Config", value: "export", default: current === "export" }
      )
    );
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`dev:refresh:${guildId}`).setLabel("Atualizar").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`dev:maintenance:${guildId}`).setLabel("Manutenção").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`dev:fixConfig:${guildId}`).setLabel("Auto-corrigir").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`dev:editConfig:${guildId}`).setLabel("Editar Config").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`dev:backup:${guildId}`).setLabel("Restaurar Servidor").setStyle(ButtonStyle.Secondary)
    );
  const exportRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`dev:export:${guildId}`).setLabel("Exportar Config").setStyle(ButtonStyle.Success)
    );
  const closeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`dev:close:${guildId}`).setLabel("Apagar Painel").setStyle(ButtonStyle.Danger)
  );
  return [select, actions, exportRow, closeRow];
}

function devSupportEmbed(guild, config) {
  const invalid = findInvalidConfig(guild, config);
  const openTickets = Object.values(config.tickets || {}).filter(ticket => ticket?.open).length;
  const closedTickets = Object.values(config.tickets || {}).filter(ticket => ticket && !ticket.open).length;
  return new EmbedBuilder()
    .setTitle("Relatório de Suporte")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      `Servidor: **${guild.name}** (\`${guild.id}\`)`,
      `Tickets: **${openTickets}** abertos / **${closedTickets}** fechados`,
      `Painéis de ticket: **${Object.keys(config.ticketPanels || {}).length}**`,
      `Logs configurados: **${Object.values(config.logs || {}).filter(Boolean).length}**`,
      `Segurança: **${config.security?.enabled ? "ativada" : "desativada"}**`,
      `Problemas encontrados: **${invalid.length}**`,
      invalid.length ? invalid.slice(0, 8).map(item => `- ${item}`).join("\n") : "Checklist básico OK."
    ].join("\n"));
}

function findInvalidConfig(guild, config) {
  const problems = [];
  for (const [key, channelId] of Object.entries(config.logs || {})) {
    if (channelId && !guild.channels.cache.has(channelId)) problems.push(`Log ${key}: canal inexistente`);
  }
  if (config.welcome?.channelId && !guild.channels.cache.has(config.welcome.channelId)) problems.push("Boas-vindas: canal inexistente");
  for (const [id, panel] of Object.entries(config.ticketPanels || {})) {
    if (panel.panelChannelId && !guild.channels.cache.has(panel.panelChannelId)) problems.push(`Ticket ${id}: canal do painel inexistente`);
    if (panel.categoryId && !guild.channels.cache.has(panel.categoryId)) problems.push(`Ticket ${id}: categoria inexistente`);
    for (const roleId of panel.staffRoleIds || []) {
      if (!guild.roles.cache.has(roleId)) problems.push(`Ticket ${id}: cargo staff inexistente`);
    }
  }
  return problems;
}

function buildDevDiagnostic(guild, config) {
  const invalid = findInvalidConfig(guild, config);
  const errors = getRecentErrors(5);
  const maintenance = config.dev?.maintenance || { enabled: false };
  return new EmbedBuilder()
    .setTitle("Diagnóstico Dev")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      `Node: **${process.version}**`,
      `Plataforma: **${process.platform}**`,
      `PID: **${process.pid}**`,
      `Memória RSS: **${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB**`,
      `Banco/config: **${process.env.MONGO_URI ? "MongoDB configurado" : "JSON local"}**`,
      `DISCORD_TOKEN: **${process.env.DISCORD_TOKEN ? "definido" : "faltando"}**`,
      `Devs autorizados: **${DEV_USER_IDS.size}**`,
      `Manutenção: **${maintenance.enabled ? "ativa" : "desativada"}**`,
      "",
      "**Configurações inválidas**",
      invalid.length ? invalid.slice(0, 12).map(item => `- ${item}`).join("\n") : "Nenhuma encontrada.",
      "",
      "**Erros recentes**",
      errors.length ? errors.map(error => `- ${error.source}: ${error.message}`).join("\n").slice(0, 900) : "Nenhum erro registrado."
    ].join("\n"));
}

function buildDevTickets(guild, config) {
  const tickets = Object.entries(config.tickets || {});
  const open = tickets.filter(([, ticket]) => ticket?.open);
  return new EmbedBuilder()
    .setTitle("Tickets - Suporte Dev")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      `Painéis: **${Object.keys(config.ticketPanels || {}).length}**`,
      `Abertos: **${open.length}**`,
      `Fechados: **${tickets.length - open.length}**`,
      "",
      open.length ? open.slice(0, 15).map(([channelId, ticket]) => `<#${channelId}> | dono <@${ticket.ownerId}> | painel \`${ticket.panelId}\``).join("\n") : "Nenhum ticket aberto."
    ].join("\n"));
}

function buildDevBan(guild, config) {
  const me = guild.members.me;
  const canBanMembers = Boolean(me?.permissions?.has(PermissionsBitField.Flags.BanMembers));
  return new EmbedBuilder()
    .setTitle("Banimento via Bot")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      "Use esta tela para escolher um usuário e abrir a confirmação de banimento.",
      "",
      "**Como funciona**",
      "1. Selecione o usuário que deve ser banido.",
      "2. Informe o motivo na modal.",
      "3. O bot executa o banimento no servidor."
    ].join("\n"))
    .addFields(
      { name: "Permissão do bot", value: canBanMembers ? "OK - o bot consegue banir membros." : "FALTA - o bot não tem permissão para banir membros.", inline: false },
      { name: "Aviso", value: "O ban é executado pelo bot, não pelo painel. Isso deixa o fluxo mais controlado e auditável.", inline: false }
    );
}

function buildDevPermissions(guild, config) {
  const me = guild.members.me;
  const flags = [
    "Administrator",
    "ManageChannels",
    "ManageRoles",
    "ManageMessages",
    "EmbedLinks",
    "AttachFiles",
    "ReadMessageHistory",
    "Connect",
    "Speak"
  ];
  return new EmbedBuilder()
    .setTitle("Permissões do Bot")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription(flags.map(name => {
      const flag = PermissionsBitField.Flags[name];
      return `${me?.permissions?.has(flag) ? "OK" : "FALTA"} - ${name}`;
    }).join("\n"));
}

function buildDevErrors(config) {
  const errors = getRecentErrors(10);
  return new EmbedBuilder()
    .setTitle("Últimos Erros")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription(errors.length ? errors.map(error => [
      `<t:${Math.floor(error.createdAt / 1000)}:R> **${error.source}**`,
      `\`${error.message.slice(0, 180)}\``
    ].join("\n")).join("\n\n").slice(0, 3500) : "Nenhum erro registrado.");
}

function buildDevConfig(guild, config) {
  return new EmbedBuilder()
    .setTitle("Configurações Dev")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      `Servidor: **${guild.name}** (\`${guild.id}\`)`,
      "",
      "**Bot**",
      `Prefixo: \`${config.prefix}\``,
      `Idioma: \`${config.language || "pt-br"}\``,
      `Cor padrão: \`${config.menuColor || "#2B6CFF"}\``,
      "",
      "**Canais**",
      `Relatórios: ${config.reports?.channelId ? `<#${config.reports.channelId}>` : "`não configurado`"}`,
      `Feedback: ${config.feedback?.channelId ? `<#${config.feedback.channelId}>` : "`não configurado`"}`,
      "",
      "Use **Editar Config** para alterar esses valores por ID."
    ].join("\n"));
}

function buildDevHealth(guild, config) {
  const wsPing = Math.round(guild.client.ws.ping);
  const uptime = formatDuration(process.uptime() * 1000);
  const memoryRss = Math.round(process.memoryUsage().rss / 1024 / 1024);
  const memoryHeap = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
  const member = guild.members.me;
  return new EmbedBuilder()
    .setTitle("Saúde em tempo real")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      `Ping WS: **${wsPing}ms**`,
      `Uptime: **${uptime}**`,
      `Memória RSS: **${memoryRss} MB**`,
      `Heap em uso: **${memoryHeap} MB**`,
      `Guilds no cache: **${guild.client.guilds.cache.size}**`,
      `Canais no cache: **${guild.channels.cache.size}**`,
      `Membros no cache: **${guild.members.cache.size}**`,
      `Permissão Enviar Mensagens: **${member?.permissions?.has(PermissionsBitField.Flags.SendMessages) ? "OK" : "FALTA"}**`,
      `Permissão EmbedLinks: **${member?.permissions?.has(PermissionsBitField.Flags.EmbedLinks) ? "OK" : "FALTA"}**`,
      "",
      "Use Atualizar para obter uma nova leitura."
    ].join("\n"))
    .setTimestamp();
}

function buildDevMaintenance(guild, config, userId) {
  const maintenance = config.dev?.maintenance || { enabled: false };
  const roleLevel = resolveDevRoleLevel(guild, userId);
  return new EmbedBuilder()
    .setTitle("Manutenção e Segurança")
    .setColor(config.menuColor || "#2B6CFF")
    .setDescription([
      `Nível atual: **${roleLevel}**`,
      `Estado: **${maintenance.enabled ? "ATIVA" : "DESATIVADA"}**`,
      `Motivo: ${maintenance.reason || "Não informado"}`,
      `Atualizado por: ${maintenance.updatedBy ? `<@${maintenance.updatedBy}>` : "Ninguém"}`,
      "",
      "Ações sensíveis pedem confirmação para evitar erro operacional."
    ].join("\n"));
}

function resolveDevRoleLevel(guild, userId) {
  if (DEV_USER_IDS.has(userId)) return "owner";
  const member = guild.members.cache.get(userId);
  if (member?.permissions?.has(PermissionsBitField.Flags.Administrator)) return "admin";
  if (member?.permissions?.has(PermissionsBitField.Flags.ManageGuild)) return "manager";
  return "viewer";
}

function canRunDevDangerousAction(guild, userId) {
  const level = resolveDevRoleLevel(guild, userId);
  return level === "owner" || level === "admin";
}

function applyConfigAutofix(guild, config) {
  const summary = {
    removedLogChannels: 0,
    clearedWelcomeChannel: 0,
    clearedTicketPanelChannels: 0,
    clearedTicketPanelCategories: 0,
    removedStaffRoles: 0
  };
  const updated = saveGuildConfig(guild.id, cfg => {
    for (const [key, channelId] of Object.entries(cfg.logs || {})) {
      if (channelId && !guild.channels.cache.has(channelId)) {
        cfg.logs[key] = null;
        summary.removedLogChannels += 1;
      }
    }
    if (cfg.welcome?.channelId && !guild.channels.cache.has(cfg.welcome.channelId)) {
      cfg.welcome.channelId = null;
      summary.clearedWelcomeChannel += 1;
    }
    for (const panel of Object.values(cfg.ticketPanels || {})) {
      if (panel.panelChannelId && !guild.channels.cache.has(panel.panelChannelId)) {
        panel.panelChannelId = null;
        summary.clearedTicketPanelChannels += 1;
      }
      if (panel.categoryId && !guild.channels.cache.has(panel.categoryId)) {
        panel.categoryId = null;
        summary.clearedTicketPanelCategories += 1;
      }
      const before = Array.isArray(panel.staffRoleIds) ? panel.staffRoleIds.length : 0;
      panel.staffRoleIds = (panel.staffRoleIds || []).filter(roleId => guild.roles.cache.has(roleId));
      summary.removedStaffRoles += Math.max(0, before - panel.staffRoleIds.length);
    }
  });
  const lines = [
    `Logs inválidos removidos: ${summary.removedLogChannels}`,
    `Canal de boas-vindas limpo: ${summary.clearedWelcomeChannel}`,
    `Canais de painel limpos: ${summary.clearedTicketPanelChannels}`,
    `Categorias de painel limpas: ${summary.clearedTicketPanelCategories}`,
    `Cargos de staff removidos: ${summary.removedStaffRoles}`
  ];
  return { updated, lines };
}

function sanitizedConfigAttachment(config) {
  const sanitized = JSON.parse(JSON.stringify(config));
  return new AttachmentBuilder(Buffer.from(JSON.stringify(sanitized, null, 2), "utf8"), { name: "nox-guild-config.json" });
}

async function refreshCommunityPanelFromSession(message, session, updatedConfig, section = "home") {
  if (!session?.panelChannelId || !session?.panelMessageId) return;
  const channel = message.guild.channels.cache.get(session.panelChannelId);
  if (!channel?.isTextBased?.()) return;
  const panelMessage = await channel.messages.fetch(session.panelMessageId).catch(() => null);
  if (!panelMessage) return;
  await panelMessage.edit(communitySectionMenu(updatedConfig, session.panelSection || section)).catch(() => null);
}

async function refreshSecurityPanelFromSession(message, session, updatedConfig, section = "enabled") {
  if (!session?.panelChannelId || !session?.panelMessageId) return;
  const channel = message.guild.channels.cache.get(session.panelChannelId);
  if (!channel?.isTextBased?.()) return;
  const panelMessage = await channel.messages.fetch(session.panelMessageId).catch(() => null);
  if (!panelMessage) return;
  await panelMessage.edit(securityOptionMenu(updatedConfig, session.panelSection || section, message.client.user)).catch(() => null);
}

function isDevCommand(content, prefix) {
  return content === "dev" || content === `${String(prefix || "").toLowerCase()}dev`;
}

function isChangelogCommand(content, prefix) {
  return content === "changelog" || content === `${String(prefix || "").toLowerCase()}changelog`;
}

function isDevUser(message) {
  return DEV_USER_IDS.has(message.author.id);
}

function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [
    days ? `${days}d` : null,
    hours ? `${hours}h` : null,
    minutes ? `${minutes}m` : null,
    `${seconds}s`
  ].filter(Boolean).join(" ");
}

async function handleTicketChatInput(message, session) {
  const text = message.content.trim();
  const imageUrls = [
    ...message.attachments.map(attachment => getAttachmentImageUrl(attachment)).filter(Boolean),
    ...parseImageLinks(text)
  ].filter(Boolean).slice(0, 10);
  const imageUrl = imageUrls[0] || null;
  let nextMenu = null;
  let saved = "Configuração salva.";

  const isSalesTicket = session.scope === "sales";
  const config = saveGuildConfig(message.guild.id, cfg => {
    const root = isSalesTicket ? (cfg.sales.ticket = cfg.sales.ticket || {}) : cfg.ticket;
    const panels = isSalesTicket ? (cfg.sales.ticketPanels = cfg.sales.ticketPanels || {}) : cfg.ticketPanels;
    const panel = panels?.[session.panelId || root.selectedPanelId];
    if (!panel) return;
    const kind = session.kind;
    const key = kind === "internal" ? "internalEmbed" : "panelEmbed";

    if (session.type === "ticket:embedImage") {
      if (!imageUrls.length) return;
      panel[key] = panel[key] || { color: panel.color || "#2B6CFF", items: [] };
      panel[key].items = normalizeTicketEmbedItems(panel[key].items || []);
      const item = panel[key].items.find(entry => entry.id === session.itemId && entry.type === "gallery");
      if (item) item.images = [...imageUrls, ...(item.images || []).filter(url => !imageUrls.includes(url))].slice(0, 10);
      else panel[key].items.push({ id: `item_${Date.now()}`, type: "gallery", images: imageUrls });
      if (kind === "panel") panel.image = imageUrl;
      saved = imageUrls.length > 1 ? `${imageUrls.length} imagens salvas na embed.` : "Imagem salva na embed.";
      return;
    }

    if (session.type === "ticket:panelImage") {
      if (!imageUrl) return;
      const field = session.field === "thumbnailImage" ? "thumbnailImage" : "bannerImage";
      panel[field] = imageUrl;
      if (field === "bannerImage") panel.image = imageUrl;
      saved = field === "bannerImage" ? "Banner salvo no ticket." : "Thumbnail salva no ticket.";
      return;
    }

    if (session.type === "ticket:embedText") {
      const [titleLine = "", ...descriptionLines] = text.split(/\r?\n/);
      const title = resolveGuildEmojiText(message.guild, titleLine.trim());
      const description = resolveGuildEmojiText(message.guild, descriptionLines.join("\n").trim());
      panel[key] = panel[key] || { color: panel.color || "#2B6CFF", items: [] };
      panel[key].items = normalizeTicketEmbedItems(panel[key].items || []);
      if (session.itemId === "new") {
        panel[key].items.push({ id: `item_${Date.now()}`, type: "text", title, description, thumbnail: null });
      } else {
        const item = panel[key].items.find(entry => entry.id === session.itemId);
        if (item) {
          item.title = title || item.title;
          item.description = description || item.description || "";
        }
      }
      if (kind === "panel") {
        if (title) panel.title = title;
        if (description) panel.description = description;
      } else if (description || title) {
        panel.openMessage = description || title;
      }
      return;
    }

    if (session.type === "ticket:embedColor") {
      const color = normalizeColor(text, panel[key]?.color || panel.color || "#2B6CFF");
      panel[key] = panel[key] || { color, items: [] };
      panel[key].color = color;
      if (kind === "panel") panel.color = color;
      return;
    }

    if (session.type === "ticket:buttonField") {
      panel.button = panel.button || {};
      if (session.field === "description") panel.button.description = resolveGuildEmojiText(message.guild, text) || panel.description;
      if (session.field === "emoji") panel.button.emoji = text || null;
      if (session.field === "color") {
        const allowed = ["Primary", "Secondary", "Success", "Danger"];
        panel.button.color = allowed.find(item => item.toLowerCase() === text.toLowerCase()) || "Success";
      }
      return;
    }

    if (session.type === "ticket:selectOption") {
      const [titleLine = "", descriptionLine = "", emojiLine = ""] = text.split(/\r?\n/);
      const title = resolveGuildEmojiText(message.guild, titleLine.trim());
      const description = resolveGuildEmojiText(message.guild, descriptionLine.trim());
      panel.selectOptions = panel.selectOptions || [];
      if (session.mode === "add") {
        const option = {
          id: `option_${Date.now()}`,
          title: title || "Opcao",
          description: description || null,
          emoji: emojiLine.trim() || null,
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
          option.emoji = emojiLine.trim() || null;
        }
      }
      return;
    }

    if (session.type === "ticket:selectEmbed") {
      const [titleLine = "", colorLine = "", ...descriptionLines] = text.split(/\r?\n/);
      const option = panel.selectOptions?.find(item => item.id === panel.selectedSelectOptionId);
      if (option) {
        option.embed = {
          title: resolveGuildEmojiText(message.guild, titleLine.trim()) || option.title,
          color: normalizeColor(colorLine.trim() || panel.color || "#2B6CFF"),
          description: resolveGuildEmojiText(message.guild, descriptionLines.join("\n").trim()) || option.description || ""
        };
      }
    }
  });

  const root = isSalesTicket ? config.sales?.ticket : config.ticket;
  const panels = isSalesTicket ? config.sales?.ticketPanels : config.ticketPanels;
  const panel = panels?.[session.panelId || root.selectedPanelId];
  if (panel) {
    if (isSalesTicket) {
      if (session.returnTo === "button") nextMenu = salesTicketButtonMenu(config, panel.id);
      else if (session.returnTo === "selectOption") nextMenu = salesTicketSelectOptionMenu(config, panel.selectedSelectOptionId);
      else if (session.returnTo === "manage") nextMenu = salesTicketManageMenu(config, panel.id);
      else if (session.returnTo === "images") nextMenu = salesTicketImageMenu(config, panel.id);
      else nextMenu = salesTicketEmbedConfigMenu(config, session.kind || "panel");
    } else if (session.returnTo === "button") nextMenu = ticketButtonMenu(config, panel.id);
    else if (session.returnTo === "selectOption") nextMenu = ticketSelectOptionMenu(config, panel.selectedSelectOptionId);
    else if (session.returnTo === "manage") nextMenu = ticketManageMenu(config, panel.id);
    else if (session.returnTo === "images") nextMenu = ticketImageMenu(config, panel.id);
    else nextMenu = ticketEmbedConfigMenu(config, session.kind || "panel");
  }

  await message.delete().catch(() => null);
  if (session.messageId && session.channelId && nextMenu) {
    const channel = message.guild.channels.cache.get(session.channelId);
    const origin = await channel?.messages.fetch(session.messageId).catch(() => null);
    if (origin) await origin.edit({ content: null, ...nextMenu }).catch(() => null);
  }
  return message.channel.send({ content: `${message.author}, ${imageUrl || text ? saved : "Não encontrei nada para salvar."}` })
    .then(reply => setTimeout(() => reply.delete().catch(() => null), 5000))
    .catch(() => null);
}

function normalizeTicketEmbedItems(items) {
  return (items || [])
    .filter(item => item && typeof item === "object")
    .map((item, index) => ({
      ...item,
      id: item.id || `legacy_item_${index}`
    }));
}

function parseImageLinks(value) {
  return String(value || "")
    .split(/[\s,]+/)
    .map(item => item.trim())
    .filter(item => /^https?:\/\/\S+/i.test(item))
    .slice(0, 10);
}

function getAttachmentImageUrl(attachment) {
  const contentType = attachment.contentType || "";
  const name = attachment.name || "";
  if (contentType && !contentType.startsWith("image/")) return null;
  if (!contentType && !/\.(png|jpe?g|gif|webp)$/i.test(name)) return null;
  return attachment.url || attachment.proxyURL || null;
}

function embedUsage(message, config) {
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(config.menuColor)
        .setDescription([
          `${message.author}, por favor execute o comando da maneira correta:`,
          `\`${config.prefix}embed <id_do_canal ou #canal>\` - Criar nova embed`,
          `\`${config.prefix}embed editar <id_da_mensagem|url_da_mensagem>\` - Editar embed existente`
        ].join("\n"))
    ]
  };
}

function parseTextChannel(message, input) {
  const id = input?.match(/^<#(\d+)>$/)?.[1] || input;
  const channel = message.guild.channels.cache.get(id);
  return channel?.isTextBased?.() ? channel : null;
}

function callPanel(guild, config) {
  const call = config.call24h || {};
  const channel = call.channelId ? guild.channels.cache.get(call.channelId) : null;
  const connectedAt = call.connectedAt ? Math.max(0, Math.floor((Date.now() - new Date(call.connectedAt).getTime()) / 1000)) : null;
  const uptime = connectedAt ? formatDuration(connectedAt) : "N/A";

  const embed = new EmbedBuilder()
    .setTitle("Nox Tweaks - Painel de call 24/7")
    .setColor(config.menuColor)
    .setDescription([
      "**Informações**",
      `Status: **${call.connected ? "Conectado" : "Desconectado"}**`,
      `Canal: ${channel ? `${channel}` : "`não configurado`"}`,
      `Última Conexão: **${uptime}**`,
      "",
      "**Observações**",
      "Após definir uma call e conectar o bot, ele ficará conectado 24/7."
    ].join("\n"))
    .setThumbnail(guild.client.user.displayAvatarURL({ size: 256 }))
    .setFooter({ text: "Nox Tweaks" })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("botcall:set").setLabel("Definir Call").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("botcall:connect").setLabel("Conectar").setStyle(ButtonStyle.Success).setDisabled(!call.channelId || call.connected),
    new ButtonBuilder().setCustomId("botcall:disconnect").setLabel("Desconectar").setStyle(ButtonStyle.Primary).setDisabled(!call.connected),
    new ButtonBuilder().setCustomId("botcall:close").setLabel("Fechar Painel").setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row] };
}

function formatDuration(totalSeconds) {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (days) return `há ${days} dia${days > 1 ? "s" : ""}`;
  if (hours) return `há ${hours} hora${hours > 1 ? "s" : ""}`;
  if (minutes) return `há ${minutes} minuto${minutes > 1 ? "s" : ""}`;
  return "agora";
}

function parseMessageLookupInput(input) {
  const text = String(input || "").trim();
  const urlMatch = text.match(/^https?:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/i);
  if (urlMatch) {
    return {
      channelId: urlMatch[2],
      messageId: urlMatch[3]
    };
  }

  const idMatch = text.match(/\d{17,20}/g);
  return {
    channelId: null,
    messageId: idMatch?.at(-1) || text || null
  };
}

async function findMessageById(guild, messageIdOrUrl) {
  const lookup = parseMessageLookupInput(messageIdOrUrl);
  if (!lookup.messageId) return null;

  const config = getGuildConfig(guild.id);
  const saved = config.embed?.messages?.[lookup.messageId];
  if (saved?.channelId) {
    const savedChannel = guild.channels.cache.get(saved.channelId);
    if (savedChannel?.isTextBased?.() && savedChannel.viewable) {
      const direct = await savedChannel.messages.fetch(lookup.messageId).catch(() => null);
      if (direct) return direct;
      deleteEmbedMessageSnapshot(guild.id, lookup.messageId);
    }
  }

  if (lookup.channelId) {
    const channel = guild.channels.cache.get(lookup.channelId);
    if (channel?.isTextBased?.() && channel.viewable) {
      const direct = await channel.messages.fetch(lookup.messageId).catch(() => null);
      if (direct) return direct;
    }
  }

  const channels = guild.channels.cache
    .filter(channel => channel.isTextBased?.() && channel.viewable)
    .map(channel => channel);

  for (const channel of channels) {
    const found = await channel.messages.fetch(lookup.messageId).catch(() => null);
    if (found) {
      const firstEmbed = found.embeds?.[0];
      if (firstEmbed) {
        const session = buildEmbedSessionState(found.channel.id, found.id, firstEmbed);
        saveEmbedMessageSnapshot(guild.id, session, {
          channelId: found.channel.id,
          messageId: found.id
        });
      }
      return found;
    }
  }

  return null;
}

function helpEmbed(message, config) {
  const p = config.prefix;
  const administration = [
    [`${p}bot-call`, "Abre o painel da call 24/7."],
    [`${p}embed`, "Abre o editor de embed."],
    [`${p}embed editar <id_mensagem|url>`, "Edita uma embed enviada pelo bot."],
    [`${p}addemoji <emoji_ou_url...> [nome]`, "Adiciona até 10 emojis."],
    [`${p}perm add @usuário`, "Libera acesso ao menu."],
    [`${p}perm remove @usuário`, "Remove acesso ao menu."],
    [`${p}perm list`, "Lista usuários liberados."]
  ];
  const moderation = [
    [`${p}ban @usuário [descrição]`, "Bane um usuário (requer permissão: Banir Membros)."],
    [`${p}unban @usuário|id`, "Remove banimento (requer permissão: Banir Membros)."],
    [`${p}mute @usuário|id <tempo>`, "Aplica timeout (requer Moderar Membros). Ex: 10s, 5m, 1h, 1d."],
    [`${p}unmute @usuário|id`, "Remove timeout (requer permissão: Moderar Membros)."]
  ];
  const communityPrincipal = [
    [`${p}help`, "Mostra esta lista."],
    [`${p}menu`, "Abre a central de configuração."],
    [`${p}site`, "Mostra o link oficial da Nox Tweaks."],
    [`${p}rank [@usuário]`, "Mostra as mensagens do rank chat do usuário."],
    [`${p}tempo [@usuário]`, "Mostra estatísticas de tempo em call e posição no ranking."],
    [`${p}perfil [@usuário]`, "Mostra o perfil em imagem com ranks, entrada e bio."],
    [`${p}perfil bio <texto>`, "Define sua bio no perfil."],
    [`${p}perfil image`, "Abre o editor visual do perfil com fundo e card direito."],
    [`${p}addbadge @usuário id nome_da_badge`, "Adiciona uma badge personalizada ao perfil."],
    [`${p}removerbadge @usuário id nome_da_badge`, "Remove uma badge personalizada do perfil."],
    [`${p}afk [motivo]`, "Ativa seu modo AFK com aviso automático em menções e respostas."]
  ];
  const menuResources = [
    "Tickets e painéis",
    "Logs",
    "Segurança",
    "Segurança avançada (allowlist, quarentena, anti-massa, rate-limit, backup, emergência)",
    "Bem-vindo",
    "Auto cargo",
    "Auto reações",
    "Auto mensagens",
    "Personalização"
  ];

  const description = [
    "Esses são os comandos reais de prefixo. As outras funções ficam dentro da central aberta por **menu**.",
    "",
    "**Administração**",
    ...administration.map(([command, description]) => `\`${command}\` - ${description}`),
    "",
    "**Moderação**",
    ...moderation.map(([command, description]) => `\`${command}\` - ${description}`),
    "",
    "**Comunidade**",
    ...communityPrincipal.map(([command, description]) => `\`${command}\` - ${description}`),
    "",
    "**Recursos pelo menu**",
    menuResources.map(item => `\`${item}\``).join(", "),
    "",
    `Total: **${administration.length + moderation.length + communityPrincipal.length} comandos de prefixo**.`
  ].join("\n");

  return new EmbedBuilder()
    .setTitle("Comandos Nox")
    .setColor(normalizeColor(config.menuColor))
    .setDescription(description)
    .setThumbnail(message.client.user.displayAvatarURL({ size: 256 }))
    .setFooter({ text: `Prefixo atual: ${p}` })
    .setTimestamp();
}
function parseEmojiInput(input) {
  if (!input) return null;
  const custom = input.match(/^<a?:([a-zA-Z0-9_]+):(\d+)>$/);
  if (custom) {
    const animated = input.startsWith("<a:");
    return {
      name: custom[1],
      url: `https://cdn.discordapp.com/emojis/${custom[2]}.${animated ? "gif" : "png"}`
    };
  }

  if (/^https?:\/\//i.test(input)) {
    return { name: null, url: input };
  }

  return null;
}

function collectEmojiInputs(message, args) {
  const fromAttachments = message.attachments
    .map(attachment => {
      const url = getAttachmentImageUrl(attachment);
      if (!url) return null;
      return { name: attachment.name?.replace(/\.[^.]+$/, ""), url };
    })
    .filter(Boolean);

  const fromArgs = args
    .map(item => parseEmojiInput(item))
    .filter(Boolean);

  return [...fromAttachments, ...fromArgs];
}

function uniqueEmojiName(guild, value, index = 0) {
  const base = sanitizeEmojiName(value) || `emoji_${index + 1}`;
  let name = base;
  let suffix = 1;
  while (guild.emojis.cache.some(emoji => emoji.name === name)) {
    const extra = String(suffix++);
    name = `${base.slice(0, Math.max(2, 32 - extra.length - 1))}_${extra}`;
  }
  return name;
}

function sanitizeEmojiName(value) {
  const name = String(value || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return name.length >= 2 ? name : null;
}

async function maybeNotifyAfkMentions(message, config) {
  const afkUsers = config.afk?.users || {};
  const alreadyNotified = new Set();

  for (const user of message.mentions.users.values()) {
    const afk = afkUsers[user.id];
    if (!afk || user.id === message.author.id || alreadyNotified.has(user.id)) continue;
    alreadyNotified.add(user.id);
    const since = afk.since ? `<t:${Math.floor(Number(afk.since) / 1000)}:R>` : null;
    const reason = String(afk.reason || "Estou AFK no momento.").slice(0, 200);
    await message.reply(`${message.author}, ${user.tag} está AFK${since ? ` (${since})` : ""}: \`${reason}\``).catch(() => null);
  }

  const repliedUserId = await getRepliedUserId(message);
  if (!repliedUserId || repliedUserId === message.author.id || alreadyNotified.has(repliedUserId)) return;
  const afk = afkUsers[repliedUserId];
  if (!afk) return;
  const user = await message.client.users.fetch(repliedUserId).catch(() => null);
  const since = afk.since ? `<t:${Math.floor(Number(afk.since) / 1000)}:R>` : null;
  const reason = String(afk.reason || "Estou AFK no momento.").slice(0, 200);
  await message.reply(`${message.author}, ${user?.tag || `<@${repliedUserId}>`} está AFK${since ? ` (${since})` : ""}: \`${reason}\``).catch(() => null);
}

async function maybeClearAfkOnReturn(message, config, cmd, hasPrefix) {
  const afk = config.afk?.users?.[message.author.id];
  if (!afk) return;
  if (hasPrefix && cmd === "afk") return;

  saveGuildConfig(message.guild.id, cfg => {
    cfg.afk = cfg.afk || { users: {} };
    cfg.afk.users = cfg.afk.users || {};
    delete cfg.afk.users[message.author.id];
  });
  await message.reply(`${message.author}, seu AFK foi desativado.`).catch(() => null);
}

async function getRepliedUserId(message) {
  if (!message.reference?.messageId) return null;
  const referenced = await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
  return referenced?.author?.id || null;
}

function parseUserId(value) {
  const match = String(value || "").match(/\d{17,20}/);
  return match?.[0] || null;
}

function normalizeBadgeNameFromArgs(parts) {
  const filtered = (Array.isArray(parts) ? parts : [])
    .map(part => String(part || "").trim())
    .filter(Boolean);
  if (!filtered.length) return "";
  const startIndex = filtered[0]?.toLowerCase() === "id" ? 1 : 0;
  return filtered.slice(startIndex).join(" ").trim();
}

function normalizeBadgeId(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function matchesBadgeDefinition(definition, badgeId, badgeName) {
  const definedId = normalizeBadgeId(definition?.id);
  const definedName = normalizeBadgeId(definition?.name);
  const wantedId = normalizeBadgeId(badgeId);
  const wantedName = normalizeBadgeId(badgeName);
  return Boolean(
    (definedId && definedId === wantedId) ||
    (definedName && definedName === wantedId) ||
    (definedId && definedId === wantedName) ||
    (definedName && definedName === wantedName)
  );
}

function parseChannelId(value) {
  const match = String(value || "").match(/\d{17,20}/);
  return match?.[0] || null;
}

function parseDurationToSeconds(value) {
  const text = String(value || "").trim().toLowerCase();
  const match = text.match(/^(\d+)\s*([smhd])$/);
  if (!match) return 0;
  const amount = Number.parseInt(match[1], 10);
  const unit = match[2];
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (unit === "s") return amount;
  if (unit === "m") return amount * 60;
  if (unit === "h") return amount * 3600;
  if (unit === "d") return amount * 86400;
  return 0;
}

async function replyAndDelete(message, payload, delayMs = 15_000) {
  const sent = await message.reply(payload).catch(() => null);
  if (!sent) return null;
  setTimeout(() => {
    sent.delete().catch(() => null);
  }, delayMs);
  return sent;
}

async function sendTemporaryMessage(channel, payload, delayMs = 15_000) {
  const sent = await channel.send(payload).catch(() => null);
  if (!sent) return null;
  setTimeout(() => {
    sent.delete().catch(() => null);
  }, delayMs);
  return sent;
}

function getRankPosition(store, userId, metric) {
  const sorted = Object.entries(store || {})
    .map(([id, data]) => ({ id, value: Number(data?.[metric] || 0) }))
    .filter(entry => entry.value > 0)
    .sort((a, b) => b.value - a.value);
  const index = sorted.findIndex(entry => entry.id === userId);
  return index >= 0 ? index + 1 : 0;
}

function formatRankDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h} hora(s) ${m} minuto(s) ${s} segundo(s)`;
}

module.exports = {
  applyConfigAutofix,
  buildDevDiagnostic,
  buildDevErrors,
  buildDevHealth,
  buildDevMaintenance,
  buildDevPanel,
  buildDevBan,
  buildDevConfig,
  buildDevPermissions,
  buildDevTickets,
  canRunDevDangerousAction,
  callPanel,
  handleMessageCreate,
  resolveDevRoleLevel,
  sanitizedConfigAttachment
};
