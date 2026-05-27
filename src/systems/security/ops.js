const fs = require("fs");
const path = require("path");
const { PermissionsBitField } = require("discord.js");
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
  triggerEmergencyMode,
  writeGuildConfigBackup
};

