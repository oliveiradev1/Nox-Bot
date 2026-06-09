const { ChannelType } = require("discord.js");
const { getGuildConfig, saveGuildConfig } = require("../../database/guildStore");
const { logEmbed, sendLog, userLogEmbed } = require("../../utils/logs");
const { startCall24hAutoReconnect } = require("../../systems/call24h");
const { syncCommunityMemberCounter } = require("../../systems/community/memberCounterSync");
const { runInviteCleanup } = require("../../systems/security/inviteCleanup");
const { writeGuildConfigBackup } = require("../../systems/security/ops");
const { wait } = require("../helpers/common");

function startSchedulers(client) {
  startAutoMessages(client);
  startMessageCleanupScheduler(client);
  startCall24hAutoReconnect(client);
  startConfigBackupScheduler(client);
  startRankBoardScheduler(client);
  startMemberCounterScheduler(client);
  startInviteCleanupScheduler(client);
}

function startMessageCleanupScheduler(client) {
  if (client.__noxMessageCleanupStarted) return;
  client.__noxMessageCleanupStarted = true;
  client.__noxMessageCleanupRunning = new Set();

  setInterval(async () => {
    const now = getSaoPauloNow();
    for (const guild of client.guilds.cache.values()) {
      const config = getGuildConfig(guild.id);
      const cleanup = config.messageCleanup;
      if (!cleanup?.enabled || !cleanup.targets?.length) continue;
      if ((cleanup.time || "03:00") !== now.time) continue;
      if (cleanup.lastRunDate === now.date) continue;
      if (client.__noxMessageCleanupRunning.has(guild.id)) continue;

      client.__noxMessageCleanupRunning.add(guild.id);
      saveGuildConfig(guild.id, cfg => {
        cfg.messageCleanup.lastRunDate = now.date;
      });

      runMessageCleanup(guild)
        .catch(error => console.error(`Erro na limpeza de mensagens em ${guild.id}:`, error))
        .finally(() => client.__noxMessageCleanupRunning.delete(guild.id));
    }
  }, 15_000);
}

async function runMessageCleanup(guild) {
  const config = getGuildConfig(guild.id);
  const cleanup = config.messageCleanup;
  const channels = resolveCleanupChannels(guild, cleanup.targets || []);
  if (!channels.length) return;

  const warningEmbed = buildCleanupWarningEmbed(config);
  for (const channel of channels) await channel.send({ embeds: [warningEmbed] }).catch(() => null);

  await wait(10_000);

  let deletedTotal = 0;
  for (const channel of channels) deletedTotal += await deleteRecentMessages(channel);

  await sendLog(guild, "basic", userLogEmbed("Limpeza de mensagens executada", guild.client.user, [
    `Canais limpos: **${channels.length}**`,
    `Mensagens deletadas: **${deletedTotal}**`,
    `Horário: <t:${Math.floor(Date.now() / 1000)}:F>`
  ], config.menuColor));
}

function resolveCleanupChannels(guild, targets) {
  const channels = new Map();
  for (const target of targets) {
    const source = guild.channels.cache.get(target.id);
    if (!source) continue;
    if (target.type === "category" || source.type === ChannelType.GuildCategory) {
      for (const channel of guild.channels.cache.values()) {
        if (channel.parentId === source.id && isCleanableTextChannel(channel)) channels.set(channel.id, channel);
      }
      continue;
    }
    if (target.type === "voice" || source.type === ChannelType.GuildVoice || source.type === ChannelType.GuildStageVoice) {
      const parentId = source.parentId || null;
      if (!parentId) continue;
      for (const channel of guild.channels.cache.values()) {
        if (channel.parentId === parentId && isCleanableTextChannel(channel)) channels.set(channel.id, channel);
      }
      continue;
    }
    if (isCleanableTextChannel(source)) channels.set(source.id, source);
  }
  return [...channels.values()];
}

function isCleanableTextChannel(channel) {
  return channel?.isTextBased?.() && [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type);
}

function buildCleanupWarningEmbed(config) {
  const data = config.messageCleanup?.warningEmbed || {};
  const embed = logEmbed(
    data.title || "Limpeza de mensagens",
    data.description || "Este canal será limpo em 10 segundos.",
    data.color || config.menuColor
  );
  if (data.image) embed.setImage(data.image);
  if (data.thumbnail) embed.setThumbnail(data.thumbnail);
  if (data.footer) embed.setFooter({ text: data.footer });
  return embed;
}

async function deleteRecentMessages(channel) {
  let deletedTotal = 0;
  let before = null;
  const minTimestamp = Date.now() - 14 * 24 * 60 * 60 * 1000;

  for (let page = 0; page < 100; page += 1) {
    const fetchOptions = before ? { limit: 100, before } : { limit: 100 };
    const messages = await channel.messages.fetch(fetchOptions).catch(() => null);
    if (!messages?.size) break;
    before = messages.last()?.id;

    const recent = messages.filter(message => message.createdTimestamp > minTimestamp);
    if (!recent.size) break;

    const deleted = await channel.bulkDelete(recent, true).catch(() => null);
    deletedTotal += deleted?.size || 0;
    if (messages.size < 100) break;
    await wait(1_000);
  }
  return deletedTotal;
}

function getSaoPauloNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date()).reduce((acc, part) => {
    if (part.type !== "literal") acc[part.type] = part.value;
    return acc;
  }, {});

  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function startAutoMessages(client) {
  if (client.__noxAutoMessagesStarted) return;
  client.__noxAutoMessagesStarted = true;
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      const config = getGuildConfig(guild.id);
      if (!config.autoMessages?.enabled) continue;
      const now = Date.now();
      for (const item of config.autoMessages.items || []) {
        if (!item.enabled) continue;
        const intervalMs = Math.max(1, Number(item.intervalMinutes) || 60) * 60_000;
        if (item.lastSentAt && now - item.lastSentAt < intervalMs) continue;
        const channel = guild.channels.cache.get(item.channelId);
        if (!channel?.isTextBased()) continue;
        const payload = item.mode === "embed"
          ? { embeds: [logEmbed("Mensagem automática", item.message, config.menuColor)] }
          : { content: item.message };
        const sent = await channel.send(payload).catch(() => null);
        if (sent) {
          saveGuildConfig(guild.id, cfg => {
            const saved = cfg.autoMessages.items.find(entry => entry.id === item.id);
            if (saved) saved.lastSentAt = now;
          });
        }
      }
    }
  }, 60_000);
}

function startConfigBackupScheduler(client) {
  if (client.__noxConfigBackupStarted) return;
  client.__noxConfigBackupStarted = true;
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      const config = getGuildConfig(guild.id);
      const backupCfg = config.security?.configBackups || {};
      if (!backupCfg.enabled) continue;
      const now = Date.now();
      const intervalMs = Math.max(30, Number(backupCfg.intervalMinutes) || 360) * 60_000;
      const last = Number(backupCfg.lastBackupAt) || 0;
      if (last && now - last < intervalMs) continue;

      writeGuildConfigBackup(guild.id);
      saveGuildConfig(guild.id, cfg => {
        cfg.security = cfg.security || {};
        cfg.security.configBackups = cfg.security.configBackups || {};
        cfg.security.configBackups.lastBackupAt = now;
      });

      const backupChannel = backupCfg.channelId ? guild.channels.cache.get(backupCfg.channelId) : null;
      if (backupChannel?.isTextBased?.()) {
        const nextMs = now + intervalMs;
        await backupChannel.send({
          embeds: [logEmbed("Backup Automático Realizado", [
            `Data: <t:${Math.floor(now / 1000)}:F>`,
            `Próximo Backup: <t:${Math.floor(nextMs / 1000)}:F>`
          ].join("\n"), config.menuColor)],
        }).catch(() => null);
      }
    }
  }, 60_000);
}

function startRankBoardScheduler(client) {
  if (client.__noxRankBoardStarted) return;
  client.__noxRankBoardStarted = true;
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      const config = getGuildConfig(guild.id);
      await updateCallRankBoard(guild, config);
      await updateChatRankBoard(guild, config);
    }
  }, 5 * 60_000);
}

function startMemberCounterScheduler(client) {
  if (client.__noxMemberCounterStarted) return;
  client.__noxMemberCounterStarted = true;

  const run = async () => {
    for (const guild of client.guilds.cache.values()) {
      await syncCommunityMemberCounter(guild);
    }
  };

  run().catch(() => null);
  setInterval(() => {
    run().catch(error => console.error("Erro ao atualizar contador de membros:", error));
  }, 5 * 60_000);
}

function startInviteCleanupScheduler(client) {
  if (client.__noxInviteCleanupStarted) return;
  client.__noxInviteCleanupStarted = true;

  const run = async () => {
    for (const guild of client.guilds.cache.values()) {
      await runInviteCleanup(guild).catch(() => null);
    }
  };

  run().catch(() => null);
  setInterval(() => {
    run().catch(error => console.error("Erro ao limpar convites:", error));
  }, 60_000);
}

async function updateCallRankBoard(guild, config) {
  const callCfg = config.community?.ranks?.call;
  if (!callCfg?.enabled || !callCfg.rankChannelId) return;
  const channel = guild.channels.cache.get(callCfg.rankChannelId);
  if (!channel?.isTextBased?.()) return;
  const lines = buildTopLines(config.community?.ranks?.call?.users || {}, "seconds");
  const payload = { embeds: [logEmbed(" Ranking de Tempo em Call", lines.join("\n"), config.menuColor)] };

  let message = null;
  if (callCfg.rankMessageId) {
    message = await channel.messages.fetch(callCfg.rankMessageId).catch(() => null);
  }
  if (message) {
    await message.edit(payload).catch(() => null);
    return;
  }
  const sent = await channel.send(payload).catch(() => null);
  if (!sent) return;
  saveGuildConfig(guild.id, cfg => {
    cfg.community = cfg.community || {};
    cfg.community.ranks = cfg.community.ranks || {};
    cfg.community.ranks.call = cfg.community.ranks.call || {};
    cfg.community.ranks.call.rankMessageId = sent.id;
  });
}

async function updateChatRankBoard(guild, config) {
  const chatCfg = config.community?.ranks?.chat;
  if (!chatCfg?.enabled || !chatCfg.logChannelId) return;
  const channel = guild.channels.cache.get(chatCfg.logChannelId);
  if (!channel?.isTextBased?.()) return;
  const lines = buildTopLines(config.community?.ranks?.chat?.users || {}, "messages");
  const payload = { embeds: [logEmbed("Ranking de Mensagens", lines.join("\n"), config.menuColor)] };

  let message = null;
  if (chatCfg.rankMessageId) {
    message = await channel.messages.fetch(chatCfg.rankMessageId).catch(() => null);
  }
  if (message) {
    await message.edit(payload).catch(() => null);
    return;
  }
  const sent = await channel.send(payload).catch(() => null);
  if (!sent) return;
  saveGuildConfig(guild.id, cfg => {
    cfg.community = cfg.community || {};
    cfg.community.ranks = cfg.community.ranks || {};
    cfg.community.ranks.chat = cfg.community.ranks.chat || {};
    cfg.community.ranks.chat.rankMessageId = sent.id;
  });
}

function buildTopLines(store, metric) {
  const entries = Object.entries(store || {})
    .map(([userId, data]) => ({ userId, value: Number(data?.[metric] || 0) }))
    .filter(item => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
  if (!entries.length) return ["Nenhum dado ainda."];
  return entries.map((item, index) => {
    if (metric === "seconds") return `${index + 1}. <@${item.userId}>\n Tempo: ${formatDuration(item.value)}`;
    return `${index + 1}. <@${item.userId}> - Mensagens: ${item.value}`;
  });
}

function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h} h ${m} m ${s} s`;
}

module.exports = {
  startSchedulers,
  updateCallRankBoard
};


