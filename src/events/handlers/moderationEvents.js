const { getGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed } = require("../../utils/logs");
const { isTrustedActor, alertIncident } = require("../../systems/security/ops");
const { AuditLogEvent } = require("discord.js");
const recentMemberRoles = new Map();

function registerModerationEvents(client) {
  client.on("guildMemberRemove", async (member) => {
    const roleIds = member.roles?.cache?.map(role => role.id).filter(id => id !== member.guild.id) || [];
    recentMemberRoles.set(`${member.guild.id}:${member.id}`, {
      roleIds,
      createdAt: Date.now()
    });
  });

  client.on("guildBanAdd", async (ban) => {
    const config = getGuildConfig(ban.guild.id);
    const entry = await ban.guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 1 })
      .then(logs => logs.entries.first() || null)
      .catch(() => null);
    const executor = entry?.executor || null;
    const executorMember = executor ? await ban.guild.members.fetch(executor.id).catch(() => null) : null;
    const allowedExecutorRoles = config.security?.antiBanConfig?.allowedExecutorRoleIds || [];
    const protectedRoleIds = config.security?.antiBanConfig?.protectedRoleIds || [];
    const targetRoleCache = recentMemberRoles.get(`${ban.guild.id}:${ban.user.id}`);
    const cachedRoles = targetRoleCache && Date.now() - Number(targetRoleCache.createdAt || 0) < 2 * 60 * 1000
      ? targetRoleCache.roleIds || []
      : [];
    const targetHasProtectedRole = protectedRoleIds.length && cachedRoles.some(roleId => protectedRoleIds.includes(roleId));
    const executorHasAllowedRole = Boolean(
      executorMember &&
      allowedExecutorRoles.length &&
      executorMember.roles?.cache?.some(role => allowedExecutorRoles.includes(role.id))
    );
    if (
      config.security.enabled &&
      config.security.antiBan &&
      !executorHasAllowedRole &&
      !targetHasProtectedRole &&
      !(executor && isTrustedActor(config, executor.id, Boolean(executor.bot)))
    ) {
      await ban.guild.members.unban(ban.user.id, "Anti ban Nox Tweaks").catch(() => null);
      await sendLog(ban.guild, "ban", userLogEmbed("Anti ban", ban.user, [
        "Ação: **usuário desbanido automáticamente**",
        "Verifique auditoria do servidor."
      ], config.menuColor));
      if (executor) {
        await alertIncident(ban.guild, "Ban suspeito bloqueado", [
          `Executor: <@${executor.id}>`,
          `Alvo: <@${ban.user.id}>`
        ]);
      }
    } else {
      await sendLog(ban.guild, "ban", userLogEmbed("Usuário banido", ban.user, [
        "Ação: **banido do servidor**"
      ], config.menuColor));
    }
  });

  client.on("guildBanRemove", async (ban) => {
    const config = getGuildConfig(ban.guild.id);
    await sendLog(ban.guild, "unban", userLogEmbed("Usuário desbanido", ban.user, [
      "Ação: **desbanido do servidor**"
    ], config.menuColor));
  });
}

module.exports = {
  registerModerationEvents
};

