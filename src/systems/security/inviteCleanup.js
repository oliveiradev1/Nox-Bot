const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { getGuildConfig, saveGuildConfig } = require("../../database/guildStore");
const { logEmbed } = require("../../utils/logs");

function defaultInviteCleanupConfig() {
  return {
    enabled: false,
    logChannelId: null,
    allowedRoleIds: [],
    intervalMinutes: null,
    lastRunAt: null
  };
}

function normalizeInviteCleanupConfig(data) {
  const current = data && typeof data === "object" ? data : {};
  return {
    enabled: current.enabled !== false,
    logChannelId: current.logChannelId || null,
    allowedRoleIds: Array.isArray(current.allowedRoleIds) ? [...new Set(current.allowedRoleIds.filter(Boolean))].slice(0, 20) : [],
    intervalMinutes: current.intervalMinutes ? Math.max(1, Number(current.intervalMinutes) || 0) : null,
    lastRunAt: current.lastRunAt || null
  };
}

function formatInviteCleanupInterval(intervalMinutes) {
  const minutes = Math.max(1, Math.floor(Number(intervalMinutes) || 0));
  if (!minutes) return "Não foi definido";
  if (minutes % 60 === 0) return `${minutes / 60} hora(s)`;
  return `${minutes} minuto(s)`;
}

async function runInviteCleanup(guild) {
  const config = getGuildConfig(guild.id);
  const cleanup = normalizeInviteCleanupConfig(config.security?.inviteCleanup);
  if (!cleanup.enabled || !cleanup.intervalMinutes) return { deleted: 0, kept: 0, total: 0, ran: false };

  const lastRun = Number(cleanup.lastRunAt) || 0;
  const intervalMs = Math.max(1, Number(cleanup.intervalMinutes) || 0) * 60_000;
  if (lastRun && Date.now() - lastRun < intervalMs) return { deleted: 0, kept: 0, total: 0, ran: false };

  const invites = await guild.invites.fetch().catch(() => null);
  if (!invites) return { deleted: 0, kept: 0, total: 0, ran: false };

  const allowedRoleIds = new Set(cleanup.allowedRoleIds || []);
  let deleted = 0;
  let kept = 0;

  for (const invite of invites.values()) {
    if (!invite?.code) continue;
    const inviterId = invite.inviter?.id || null;
    const shouldKeep = inviterId ? await memberHasAllowedRole(guild, inviterId, allowedRoleIds) : false;
    if (shouldKeep) {
      kept += 1;
      continue;
    }
    const removed = await guild.invites.delete(invite.code, "Limpeza automática de convites").catch(() => null);
    if (removed) deleted += 1;
  }

  saveGuildConfig(guild.id, cfg => {
    cfg.security = cfg.security || {};
    cfg.security.inviteCleanup = normalizeInviteCleanupConfig(cfg.security.inviteCleanup);
    cfg.security.inviteCleanup.lastRunAt = Date.now();
  });

  const logChannel = cleanup.logChannelId ? guild.channels.cache.get(cleanup.logChannelId) : null;
  if (logChannel?.isTextBased?.()) {
    await logChannel.send({
      embeds: [logEmbed("Limpeza de Convites", [
        `Servidor: **${guild.name}**`,
        `Convites removidos: **${deleted}**`,
        `Convites mantidos: **${kept}**`,
        `Executado em: <t:${Math.floor(Date.now() / 1000)}:F>`
      ].join("\n"), config.menuColor)]
    }).catch(() => null);
  }

  return { deleted, kept, total: invites.size, ran: true };
}

async function memberHasAllowedRole(guild, memberId, allowedRoleIds) {
  if (!allowedRoleIds.size) return false;
  const member = await guild.members.fetch(memberId).catch(() => null);
  if (!member) return false;
  return Boolean(member.roles?.cache?.some?.(role => allowedRoleIds.has(role.id)));
}

function hasInviteCleanupPermission(botMember) {
  return Boolean(botMember?.permissions?.has?.(PermissionsBitField.Flags.ManageGuild));
}

module.exports = {
  defaultInviteCleanupConfig,
  formatInviteCleanupInterval,
  hasInviteCleanupPermission,
  normalizeInviteCleanupConfig,
  runInviteCleanup
};
