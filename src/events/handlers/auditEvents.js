const { AuditLogEvent } = require("discord.js");
const { getGuildConfig } = require("../../database/guildStore");
const { logEmbed, sendLog, userLogEmbed } = require("../../utils/logs");
const { findAuditExecutor } = require("../helpers/audit");
const { alertIncident, isTrustedActor, triggerEmergencyMode } = require("../../systems/security/ops");

const massCreateMap = new Map();

function registerAuditEvents(client) {
  client.on("channelDelete", async (channel) => {
    const config = getGuildConfig(channel.guild.id);
    const executor = await findAuditExecutor(channel.guild, AuditLogEvent.ChannelDelete, channel.id);
    await handleAntiNuke(config, channel.guild, executor, "antiChannelDelete", "Exclusao de canal detectada");
    const embed = executor
      ? userLogEmbed("Canal deletado", executor, [`Canal: \`${channel.name}\``, `ID canal: \`${channel.id}\``], config.menuColor)
      : logEmbed("Canal deletado", `Canal \`${channel.name}\` foi deletado.\nID: \`${channel.id}\`\nVerifique auditoria do servidor.`, config.menuColor);
    await sendLog(channel.guild, "channelDelete", embed);
  });

  client.on("roleDelete", async (role) => {
    const config = getGuildConfig(role.guild.id);
    const executor = await findAuditExecutor(role.guild, AuditLogEvent.RoleDelete, role.id);
    await handleAntiNuke(config, role.guild, executor, "antiRoleDelete", "Exclusao de cargo detectada");
    const embed = executor
      ? userLogEmbed("Cargo deletado", executor, [`Cargo: \`${role.name}\``, `ID cargo: \`${role.id}\``], config.menuColor)
      : logEmbed("Cargo deletado", `Cargo \`${role.name}\` foi deletado.\nID: \`${role.id}\`\nVerifique auditoria do servidor.`, config.menuColor);
    await sendLog(role.guild, "roleDelete", embed);
  });

  client.on("channelCreate", async (channel) => {
    const config = getGuildConfig(channel.guild.id);
    const executor = await findAuditExecutor(channel.guild, AuditLogEvent.ChannelCreate, channel.id);
    await handleAntiNuke(config, channel.guild, executor, "antiChannelCreate", "Criacao suspeita de canal");
    await handleMassCreate(config, channel.guild, executor, "channelCreate", "Criacao em massa de canais");
    const embed = executor
      ? userLogEmbed("Canal criado", executor, [`Canal: ${channel}`, `ID canal: \`${channel.id}\``], config.menuColor)
      : logEmbed("Canal criado", `Canal ${channel} foi criado.\nID: \`${channel.id}\``, config.menuColor);
    await sendLog(channel.guild, "channelCreate", embed);
  });

  client.on("channelUpdate", async (oldChannel, newChannel) => {
    const config = getGuildConfig(newChannel.guild.id);
    const executor = await findAuditExecutorWithRetry(newChannel.guild, AuditLogEvent.ChannelUpdate, newChannel.id);
    const embed = executor
      ? userLogEmbed("Canal atualizado", executor, [
        `Canal: ${newChannel}`,
        `Nome: **${newChannel.name}**`,
        `ID canal: \`${newChannel.id}\``,
        `Antes: \`${oldChannel.name}\``,
        `Depois: \`${newChannel.name}\``
      ], config.menuColor)
      : logEmbed("Canal atualizado", [
        `Canal: ${newChannel}`,
        `Nome: **${newChannel.name}**`,
        `ID canal: \`${newChannel.id}\``,
        `Antes: \`${oldChannel.name}\``,
        `Depois: \`${newChannel.name}\``,
        `Data: <t:${Math.floor(Date.now() / 1000)}:F>`
      ].join("\n"), config.menuColor);
    await sendLog(newChannel.guild, "channelUpdate", embed);
  });

  client.on("roleCreate", async (role) => {
    const config = getGuildConfig(role.guild.id);
    const executor = await findAuditExecutor(role.guild, AuditLogEvent.RoleCreate, role.id);
    await handleAntiNuke(config, role.guild, executor, "antiRoleCreate", "Criacao suspeita de cargo");
    await handleMassCreate(config, role.guild, executor, "roleCreate", "Criacao em massa de cargos");
    const embed = executor
      ? userLogEmbed("Cargo criado", executor, [`Cargo: ${role}`, `ID cargo: \`${role.id}\``], config.menuColor)
      : logEmbed("Cargo criado", `Cargo ${role} foi criado.\nID: \`${role.id}\``, config.menuColor);
    await sendLog(role.guild, "roleCreate", embed);
  });

  client.on("roleUpdate", async (oldRole, newRole) => {
    const config = getGuildConfig(newRole.guild.id);
    const executor = await findAuditExecutor(newRole.guild, AuditLogEvent.RoleUpdate, newRole.id);
    const embed = executor
      ? userLogEmbed("Cargo atualizado", executor, [
        `Cargo: ${newRole}`,
        `ID cargo: \`${newRole.id}\``,
        `Antes: \`${oldRole.name}\``,
        `Depois: \`${newRole.name}\``
      ], config.menuColor)
      : logEmbed("Cargo atualizado", `Cargo ${newRole} foi atualizado.\nAntes: \`${oldRole.name}\`\nDepois: \`${newRole.name}\``, config.menuColor);
    await sendLog(newRole.guild, "roleUpdate", embed);
  });

  client.on("webhookUpdate", async (channel) => {
    const guild = channel.guild;
    const config = getGuildConfig(guild.id);
    const executor = await findAuditExecutor(guild, AuditLogEvent.WebhookCreate, null);
    await handleAntiNuke(config, guild, executor, "antiWebhookCreate", "Criacao suspeita de webhook");
    await handleMassCreate(config, guild, executor, "webhookCreate", "Criacao em massa de webhooks");
  });
}

async function handleAntiNuke(config, guild, executor, settingKey, reason) {
  if (!config.security?.enabled || !config.security?.[settingKey] || config.security.observeOnly) return;
  if (!executor || executor.id === guild.ownerId || executor.id === guild.client.user.id) return;
  if (isTrustedActor(config, executor.id, Boolean(executor.bot))) return;

  const me = guild.members.me;
  const target = await guild.members.fetch(executor.id).catch(() => null);
  if (!target || !me) return;
  if (target.roles.highest.position >= me.roles.highest.position) return;

  if (target.user.bot) {
    await target.ban({ reason: `Anti-nuke: ${reason}` }).catch(() => null);
    await alertIncident(guild, "Anti-nuke acionado", [
      `Executor: <@${target.id}>`,
      `Ação: **ban**`,
      `Motivo: ${reason}`
    ]);
    return;
  }

  const action = config.security.action || "timeout";
  if (action === "ban") {
    await target.ban({ reason: `Anti-nuke: ${reason}` }).catch(() => null);
    await alertIncident(guild, "Anti-nuke acionado", [
      `Executor: <@${target.id}>`,
      "Ação: **ban**",
      `Motivo: ${reason}`
    ]);
    return;
  }
  if (action === "kick") {
    await target.kick(`Anti-nuke: ${reason}`).catch(() => null);
    await alertIncident(guild, "Anti-nuke acionado", [
      `Executor: <@${target.id}>`,
      "Ação: **kick**",
      `Motivo: ${reason}`
    ]);
    return;
  }
  await target.timeout(Math.max(5, Number(config.security.timeoutSeconds) || 60) * 1000, `Anti-nuke: ${reason}`).catch(() => null);
  await alertIncident(guild, "Anti-nuke acionado", [
    `Executor: <@${target.id}>`,
    "Ação: **timeout**",
    `Motivo: ${reason}`
  ]);
}

async function handleMassCreate(config, guild, executor, eventKey, reason) {
  if (!config.security?.enabled || !config.security?.antiMassCreate?.enabled) return;
  if (!executor || executor.id === guild.ownerId || executor.id === guild.client.user.id) return;
  if (isTrustedActor(config, executor.id, Boolean(executor.bot))) return;

  const limit = Math.max(2, Number(config.security.antiMassCreate.limit) || 3);
  const windowMs = Math.max(5, Number(config.security.antiMassCreate.windowSeconds) || 15) * 1000;
  const key = `${guild.id}:${executor.id}:${eventKey}`;
  const now = Date.now();
  const recent = (massCreateMap.get(key) || []).filter(ts => now - ts < windowMs);
  recent.push(now);
  massCreateMap.set(key, recent);

  if (recent.length < limit) return;
  massCreateMap.set(key, []);
  const settingByEvent = {
    channelCreate: "antiChannelCreate",
    roleCreate: "antiRoleCreate",
    webhookCreate: "antiWebhookCreate"
  };
  await handleAntiNuke(config, guild, executor, settingByEvent[eventKey] || "antiChannelCreate", reason);
  await triggerEmergencyMode(guild, reason);
}

async function findAuditExecutorWithRetry(guild, auditType, targetId, attempts = 2, delayMs = 900) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const executor = await findAuditExecutor(guild, auditType, targetId);
    if (executor) return executor;
    if (attempt < attempts - 1) await wait(delayMs);
  }
  return null;
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = {
  registerAuditEvents
};

