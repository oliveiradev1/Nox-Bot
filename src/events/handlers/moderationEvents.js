const { getGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed } = require("../../utils/logs");
const { isTrustedActor, alertIncident } = require("../../systems/security/ops");
const { AuditLogEvent } = require("discord.js");

function registerModerationEvents(client) {
  client.on("guildBanAdd", async (ban) => {
    const config = getGuildConfig(ban.guild.id);
    const executor = await ban.guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 1 })
      .then(logs => logs.entries.first()?.executor || null)
      .catch(() => null);
    if (config.security.enabled && config.security.antiBan && !(executor && isTrustedActor(config, executor.id, Boolean(executor.bot)))) {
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

