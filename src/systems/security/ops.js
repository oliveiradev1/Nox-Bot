const fs = require("fs");
const path = require("path");
const { ChannelType, PermissionsBitField } = require("discord.js");
const { getGuildConfig, saveGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed } = require("../../utils/logs");

const BACKUP_DIR = path.join(__dirname, "..", "..", "data", "backups");

function isTrustedActor(config, userId, isBot = false) {
  if (!userId) return false;
  const trustedUsers = new Set(config.security?.trustedUserIds || []);
  const trustedBots = new Set(config.security?.trustedBotIds || []);
  if (trustedUsers.has(userId)) return true;
  if (isBot && trustedBots.has(userId)) return true;
  return false;
}

async function alertIncident(guild, title, lines = [], color = 0xff4d4f) {
  const config = getGuildConfig(guild.id);
  await sendLog(guild, "security", userLogEmbed(title, guild.client.user, lines, color));

  if (!config.security?.incidentAlerts?.enabled) return;
  const recipients = new Map();

  if (config.security?.incidentAlerts?.dmOwner) {
    const owner = await guild.fetchOwner().catch(() => null);
    if (owner?.id) recipients.set(owner.id, owner);
  }

  for (const userId of config.security?.incidentAlerts?.userIds || []) {
    const user = await guild.client.users.fetch(userId).catch(() => null);
    if (user?.id) recipients.set(user.id, user);
  }

  if (!recipients.size) return;
  const message = [
    `Alerta de segurança em **${guild.name}**`,
    `Evento: ${title}`,
    ...lines
  ].join("\n");
  for (const user of recipients.values()) {
    await user.send(message).catch(() => null);
  }
}

async function triggerEmergencyMode(guild, reason) {
  const updated = saveGuildConfig(guild.id, cfg => {
    cfg.security.emergencyMode = cfg.security.emergencyMode || {};
    cfg.security.emergencyMode.enabled = true;
    cfg.security.emergencyMode.triggeredAt = new Date().toISOString();
    cfg.security.emergencyMode.reason = reason;
  });

  await alertIncident(guild, "Modo emergencia ativado", [
    `Motivo: ${reason}`,
    `Horário: <t:${Math.floor(Date.now() / 1000)}:F>`
  ]);
  return updated;
}

async function quarantineBotMember(member) {
  const config = getGuildConfig(member.guild.id);
  const quarantine = config.security?.botQuarantine || {};
  if (!quarantine.enabled) return;
  if (!member.user.bot) return;
  if (isTrustedActor(config, member.id, true)) return;

  const me = member.guild.members.me;
  if (!me) return;

  const dangerousFlags = [
    PermissionsBitField.Flags.Administrator,
    PermissionsBitField.Flags.ManageGuild,
    PermissionsBitField.Flags.ManageChannels,
    PermissionsBitField.Flags.ManageRoles,
    PermissionsBitField.Flags.BanMembers,
    PermissionsBitField.Flags.KickMembers,
    PermissionsBitField.Flags.ManageWebhooks,
    PermissionsBitField.Flags.MentionEveryone
  ];

  const removableRoles = member.roles.cache
    .filter(role => role.id !== member.guild.id)
    .filter(role => role.position < me.roles.highest.position)
    .filter(role => dangerousFlags.some(flag => role.permissions.has(flag)));

  if (quarantine.removeDangerousRoles && removableRoles.size) {
    await member.roles.remove([...removableRoles.values()], "Quarentena de bot suspeito").catch(() => null);
  }

  await alertIncident(member.guild, "Bot em quarentena", [
    `Bot: <@${member.id}> (\`${member.id}\`)`,
    `Cargos perigosos removidos: **${removableRoles.size}**`
  ]);
}

function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function writeGuildConfigBackup(guildId) {
  ensureBackupDir();
  const config = getGuildConfig(guildId);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(BACKUP_DIR, `${guildId}-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(config, null, 2), "utf8");
  cleanupOldBackups(guildId, config.security?.configBackups?.keep || 20);
  return file;
}

async function writeGuildStructureBackup(guild) {
  const snapshot = await buildGuildStructureSnapshot(guild);
  saveGuildConfig(guild.id, cfg => {
    cfg.security = cfg.security || {};
    cfg.security.configBackups = cfg.security.configBackups || {};
    cfg.security.configBackups.structureBackupAt = Date.now();
    cfg.security.configBackups.structureBackupGuildId = guild.id;
    cfg.security.configBackups.structureBackup = snapshot;
  });
  return snapshot;
}

async function restoreGuildStructureBackup(targetGuild, sourceGuildId) {
  const sourceConfig = getGuildConfig(sourceGuildId);
  const backup = sourceConfig.security?.configBackups?.structureBackup || null;
  if (!backup) {
    return { ok: false, reason: "Nenhum backup estrutural encontrado para esse servidor." };
  }

  return restoreGuildStructureSnapshot(targetGuild, backup);
}

async function buildGuildStructureSnapshot(guild) {
  const [rolesCollection, channelsCollection, emojisCollection] = await Promise.all([
    guild.roles.fetch().catch(() => null),
    guild.channels.fetch().catch(() => null),
    guild.emojis.fetch().catch(() => null)
  ]);

  const roles = [];
  for (const role of rolesCollection?.values?.() || []) {
    if (!role || role.id === guild.id) continue;
    roles.push({
      id: role.id,
      name: role.name,
      color: role.color,
      hoist: Boolean(role.hoist),
      mentionable: Boolean(role.mentionable),
      managed: Boolean(role.managed),
      permissions: role.permissions?.toArray?.() || [],
      position: Number(role.position) || 0,
      unicodeEmoji: role.unicodeEmoji || null
    });
  }
  roles.sort((a, b) => a.position - b.position);

  const channels = [];
  for (const channel of channelsCollection?.values?.() || []) {
    if (!channel || channel.isThread?.()) continue;
    channels.push(serializeChannelSnapshot(channel));
  }
  channels.sort((a, b) => a.position - b.position);

  const emojis = [];
  for (const emoji of emojisCollection?.values?.() || []) {
    if (!emoji) continue;
    emojis.push({
      id: emoji.id,
      name: emoji.name,
      animated: Boolean(emoji.animated),
      available: Boolean(emoji.available),
      url: emoji.url || emoji.imageURL?.({ extension: emoji.animated ? "gif" : "png", size: 256 }) || null
    });
  }

  return {
    version: 1,
    createdAt: Date.now(),
    guild: {
      id: guild.id,
      name: guild.name,
      description: guild.description || null,
      iconURL: guild.iconURL?.({ size: 256 }) || null,
      bannerURL: guild.bannerURL?.({ size: 1024 }) || null,
      splashURL: guild.splashURL?.({ size: 1024 }) || null,
      afkChannelId: guild.afkChannelId || null,
      afkTimeout: guild.afkTimeout || null,
      systemChannelId: guild.systemChannelId || null,
      rulesChannelId: guild.rulesChannelId || null,
      publicUpdatesChannelId: guild.publicUpdatesChannelId || null,
      verificationLevel: guild.verificationLevel ?? null,
      defaultMessageNotifications: guild.defaultMessageNotifications ?? null,
      explicitContentFilter: guild.explicitContentFilter ?? null,
      preferredLocale: guild.preferredLocale || null
    },
    roles,
    channels,
    emojis
  };
}

async function restoreGuildStructureSnapshot(guild, snapshot) {
  const summary = {
    rolesCreated: 0,
    channelsCreated: 0,
    emojisCreated: 0,
    skippedChannels: 0,
    skippedRoles: 0,
    errors: []
  };

  if (!snapshot || typeof snapshot !== "object") {
    return { ok: false, reason: "Snapshot de backup inválido." };
  }

  const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
  if (!me) return { ok: false, reason: "Não consegui validar minhas permissões no servidor." };

  if (snapshot.guild?.name) {
    await guild.setName(snapshot.guild.name).catch(error => summary.errors.push(`Nome do servidor: ${error.message}`));
  }
  if (snapshot.guild?.description !== undefined && typeof guild.setDescription === "function") {
    await guild.setDescription(snapshot.guild.description || null).catch(error => summary.errors.push(`Descrição: ${error.message}`));
  }
  if (snapshot.guild?.iconURL && typeof guild.setIcon === "function") {
    await guild.setIcon(snapshot.guild.iconURL).catch(error => summary.errors.push(`Ícone: ${error.message}`));
  }
  if (snapshot.guild?.bannerURL && typeof guild.setBanner === "function") {
    await guild.setBanner(snapshot.guild.bannerURL).catch(error => summary.errors.push(`Banner: ${error.message}`));
  }
  if (snapshot.guild?.splashURL && typeof guild.setSplash === "function") {
    await guild.setSplash(snapshot.guild.splashURL).catch(error => summary.errors.push(`Splash: ${error.message}`));
  }
  if (snapshot.guild?.afkTimeout && typeof guild.setAFKTimeout === "function") {
    await guild.setAFKTimeout(snapshot.guild.afkTimeout).catch(error => summary.errors.push(`AFK timeout: ${error.message}`));
  }
  if (snapshot.guild?.verificationLevel !== null && typeof guild.setVerificationLevel === "function") {
    await guild.setVerificationLevel(snapshot.guild.verificationLevel).catch(error => summary.errors.push(`Verification level: ${error.message}`));
  }
  if (snapshot.guild?.defaultMessageNotifications !== null && typeof guild.setDefaultMessageNotifications === "function") {
    await guild.setDefaultMessageNotifications(snapshot.guild.defaultMessageNotifications).catch(error => summary.errors.push(`Default notifications: ${error.message}`));
  }
  if (snapshot.guild?.explicitContentFilter !== null && typeof guild.setExplicitContentFilter === "function") {
    await guild.setExplicitContentFilter(snapshot.guild.explicitContentFilter).catch(error => summary.errors.push(`Content filter: ${error.message}`));
  }
  if (snapshot.guild?.preferredLocale && typeof guild.setPreferredLocale === "function") {
    await guild.setPreferredLocale(snapshot.guild.preferredLocale).catch(error => summary.errors.push(`Locale: ${error.message}`));
  }

  const roleMap = new Map();
  const rolePositions = [];
  const categoryMap = new Map();
  const channelMap = new Map();

  for (const role of (snapshot.roles || []).filter(item => item && !item.managed).sort((a, b) => a.position - b.position)) {
    const created = await guild.roles.create({
      name: role.name || "Cargo",
      color: role.color || undefined,
      hoist: Boolean(role.hoist),
      mentionable: Boolean(role.mentionable),
      permissions: role.permissions || []
    }).catch(error => {
      summary.errors.push(`Cargo ${role.name || role.id}: ${error.message}`);
      return null;
    });
    if (created) {
      roleMap.set(role.id, created.id);
      rolePositions.push({ role: created.id, position: role.position });
      summary.rolesCreated += 1;
    } else {
      summary.skippedRoles += 1;
    }
  }

  if (rolePositions.length && typeof guild.roles.setPositions === "function") {
    await guild.roles.setPositions(rolePositions).catch(error => summary.errors.push(`Ordenação de cargos: ${error.message}`));
  }

  const orderedChannels = [...(snapshot.channels || [])]
    .filter(channel => channel && channel.type !== ChannelType.GuildForumThread && channel.type !== ChannelType.PublicThread && channel.type !== ChannelType.PrivateThread)
    .sort((a, b) => a.position - b.position);

  const categories = orderedChannels.filter(channel => channel.type === ChannelType.GuildCategory);
  const others = orderedChannels.filter(channel => channel.type !== ChannelType.GuildCategory);

  for (const channel of [...categories, ...others]) {
    const parentId = channel.parentId ? categoryMap.get(channel.parentId) || channelMap.get(channel.parentId) || null : null;
    const permissionOverwrites = remapPermissionOverwrites(channel.permissionOverwrites || [], roleMap);
    const payload = buildChannelCreatePayload(channel, parentId, permissionOverwrites);
    if (!payload) {
      summary.skippedChannels += 1;
      continue;
    }

    const created = await guild.channels.create(payload).catch(error => {
      summary.errors.push(`Canal ${channel.name || channel.id}: ${error.message}`);
      return null;
    });

    if (!created) {
      summary.skippedChannels += 1;
      continue;
    }

    channelMap.set(channel.id, created.id);
    if (channel.type === ChannelType.GuildCategory) categoryMap.set(channel.id, created.id);
    summary.channelsCreated += 1;

    if (typeof created.setPosition === "function" && Number.isFinite(Number(channel.position))) {
      await created.setPosition(Number(channel.position)).catch(() => null);
    }
  }

  for (const emoji of snapshot.emojis || []) {
    if (!emoji?.url || !emoji?.name) continue;
    const created = await guild.emojis.create({
      attachment: emoji.url,
      name: emoji.name
    }).catch(error => {
      summary.errors.push(`Emoji ${emoji.name}: ${error.message}`);
      return null;
    });
    if (created) summary.emojisCreated += 1;
  }

  if (snapshot.guild?.systemChannelId && typeof guild.setSystemChannel === "function") {
    const mapped = channelMap.get(snapshot.guild.systemChannelId);
    if (mapped) await guild.setSystemChannel(mapped).catch(() => null);
  }
  if (snapshot.guild?.rulesChannelId && typeof guild.setRulesChannel === "function") {
    const mapped = channelMap.get(snapshot.guild.rulesChannelId);
    if (mapped) await guild.setRulesChannel(mapped).catch(() => null);
  }
  if (snapshot.guild?.publicUpdatesChannelId && typeof guild.setPublicUpdatesChannel === "function") {
    const mapped = channelMap.get(snapshot.guild.publicUpdatesChannelId);
    if (mapped) await guild.setPublicUpdatesChannel(mapped).catch(() => null);
  }
  if (snapshot.guild?.afkChannelId && typeof guild.setAFKChannel === "function") {
    const mapped = channelMap.get(snapshot.guild.afkChannelId);
    if (mapped) await guild.setAFKChannel(mapped).catch(() => null);
  }

  return { ok: true, summary, snapshot };
}

function serializeChannelSnapshot(channel) {
  const overwriteEntries = Array.from(channel.permissionOverwrites?.cache?.values?.() || []).map(overwrite => ({
    id: overwrite.id,
    type: overwrite.type,
    allow: overwrite.allow?.toArray?.() || [],
    deny: overwrite.deny?.toArray?.() || []
  }));

  return {
    id: channel.id,
    name: channel.name,
    type: channel.type,
    parentId: channel.parentId || null,
    position: Number(channel.rawPosition ?? channel.position ?? 0) || 0,
    topic: channel.topic || null,
    nsfw: Boolean(channel.nsfw),
    rateLimitPerUser: Number(channel.rateLimitPerUser || 0) || 0,
    bitrate: Number(channel.bitrate || 0) || 0,
    userLimit: Number(channel.userLimit || 0) || 0,
    rtcRegion: channel.rtcRegion || null,
    permissionOverwrites: overwriteEntries
  };
}

function remapPermissionOverwrites(overwrites, roleMap) {
  return (Array.isArray(overwrites) ? overwrites : [])
    .map(entry => {
      const type = Number(entry.type);
      const mappedId = type === 0 ? roleMap.get(entry.id) : entry.id;
      if (!mappedId) return null;
      return {
        id: mappedId,
        type,
        allow: entry.allow || [],
        deny: entry.deny || []
      };
    })
    .filter(Boolean);
}

function buildChannelCreatePayload(channel, parentId, permissionOverwrites) {
  const payload = {
    name: channel.name || "canal",
    type: channel.type,
    permissionOverwrites,
    reason: "Restauração de backup do servidor"
  };

  if (parentId) payload.parent = parentId;
  if (channel.topic) payload.topic = channel.topic;
  if (channel.nsfw !== undefined) payload.nsfw = Boolean(channel.nsfw);
  if (channel.rateLimitPerUser !== undefined && channel.type === ChannelType.GuildText) payload.rateLimitPerUser = Number(channel.rateLimitPerUser) || 0;
  if (channel.bitrate && (channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice)) payload.bitrate = Number(channel.bitrate) || 64000;
  if (channel.userLimit && channel.type === ChannelType.GuildVoice) payload.userLimit = Number(channel.userLimit) || 0;
  if (channel.rtcRegion) payload.rtcRegion = channel.rtcRegion;

  if (![ChannelType.GuildCategory, ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildStageVoice, ChannelType.GuildForum, ChannelType.GuildMedia].includes(channel.type)) {
    return null;
  }

  return payload;
}

function cleanupOldBackups(guildId, keep = 20) {
  ensureBackupDir();
  const files = fs.readdirSync(BACKUP_DIR)
    .filter(name => name.startsWith(`${guildId}-`) && name.endsWith(".json"))
    .map(name => ({ name, full: path.join(BACKUP_DIR, name), mtime: fs.statSync(path.join(BACKUP_DIR, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const file of files.slice(Math.max(1, keep))) {
    fs.unlinkSync(file.full);
  }
}

module.exports = {
  alertIncident,
  isTrustedActor,
  quarantineBotMember,
  buildGuildStructureSnapshot,
  restoreGuildStructureBackup,
  restoreGuildStructureSnapshot,
  triggerEmergencyMode,
  writeGuildConfigBackup,
  writeGuildStructureBackup
};

