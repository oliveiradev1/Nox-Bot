const { getGuildConfig, saveGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed } = require("../../utils/logs");
const { handleMusicVoiceStateUpdate } = require("../../systems/music");
const { updateCallRankBoard } = require("./schedulers");

// Runtime por usuário em call:
// - sessionStartedAt: quando entrou na call atual (para "tempo da call atual")
// - cacheStartedAt: último checkpoint não persistido (para "tempo em cache")
const callPresence = new Map();

function hasRankRole(member, settings) {
  const roleIds = (settings?.roleTimes || []).map(item => item?.roleId).filter(Boolean);
  if (!roleIds.length) return true;
  return member?.roles?.cache?.some?.(role => roleIds.includes(role.id)) || false;
}

function isAllowedVoiceChannel(channel, settings) {
  const allowedIds = settings?.categories || [];
  if (!allowedIds.length) return true;
  if (!channel) return false;
  return allowedIds.includes(channel.id) || (channel.parentId ? allowedIds.includes(channel.parentId) : false);
}

function canCountVoice(member, channel, settings) {
  if (!member || !channel) return false;
  if (!hasRankRole(member, settings)) return false;
  return isAllowedVoiceChannel(channel, settings);
}

function persistVoiceSeconds(guildId, userId, seconds) {
  if (!seconds) return;
  saveGuildConfig(guildId, cfg => {
    cfg.community = cfg.community || {};
    cfg.community.ranks = cfg.community.ranks || {};
    cfg.community.ranks.call = cfg.community.ranks.call || { enabled: false, rankChannelId: null, logChannelId: null, resetDays: 60, users: {} };
    cfg.community.ranks.call.users = cfg.community.ranks.call.users || {};
    const row = cfg.community.ranks.call.users[userId] || { seconds: 0 };
    row.seconds = Number(row.seconds || 0) + seconds;
    cfg.community.ranks.call.users[userId] = row;
  });
}

async function refreshCallRankBoard(client, guildId) {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  const config = getGuildConfig(guildId);
  await updateCallRankBoard(guild, config).catch(() => null);
}

function registerVoiceEvents(client) {
  startVoiceRankFlush(client);
  client.on("voiceStateUpdate", async (oldState, newState) => {
    handleMusicVoiceStateUpdate(oldState, newState);
    await trackVoiceRank(oldState, newState);

    if (!oldState.channelId && newState.channelId) {
      const config = getGuildConfig(newState.guild.id);
      return sendLog(newState.guild, "voiceTraffic", userLogEmbed("Entrou em call", newState.member, [
        `Canal: <#${newState.channelId}>`,
        `Entrada: <t:${Math.floor(Date.now() / 1000)}:T>`
      ], config.menuColor));
    }
    if (oldState.channelId && !newState.channelId) {
      const config = getGuildConfig(oldState.guild.id);
      return sendLog(oldState.guild, "voiceTraffic", userLogEmbed("Saiu de call", oldState.member, [
        `Canal: <#${oldState.channelId}>`,
        `Saída: <t:${Math.floor(Date.now() / 1000)}:T>`
      ], config.menuColor));
    }
    if (oldState.channelId !== newState.channelId) {
      const config = getGuildConfig(newState.guild.id);
      return sendLog(newState.guild, "voiceTraffic", userLogEmbed("Moveu de call", newState.member, [
        `Antes: <#${oldState.channelId}>`,
        `Depois: <#${newState.channelId}>`,
        `Horário: <t:${Math.floor(Date.now() / 1000)}:T>`
      ], config.menuColor));
    }
  });
}

async function trackVoiceRank(oldState, newState) {
  const member = newState.member || oldState.member;
  if (!member || member.user?.bot) return;
  const guildId = newState.guild.id;
  const userId = member.id;
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const config = getGuildConfig(guildId);
  const callCfg = config.community?.ranks?.call;
  const settings = config.community?.ranks?.settings || {};
  if (!callCfg?.enabled) {
    callPresence.delete(key);
    return;
  }

  const wasEligible = canCountVoice(member, oldState.channel, settings);
  const isEligible = canCountVoice(member, newState.channel, settings);

  if (!wasEligible && isEligible) {
    callPresence.set(key, { sessionStartedAt: now, cacheStartedAt: now });
    return;
  }
  if (wasEligible && !isEligible) {
    const state = callPresence.get(key) || { sessionStartedAt: now, cacheStartedAt: now };
    const diffSec = Math.max(0, Math.floor((now - Number(state.cacheStartedAt || now)) / 1000));
    callPresence.delete(key);
    persistVoiceSeconds(guildId, userId, diffSec);
    await refreshCallRankBoard(newState.client, guildId);
    return;
  }
  if (wasEligible && isEligible && oldState.channelId !== newState.channelId) {
    const state = callPresence.get(key) || { sessionStartedAt: now, cacheStartedAt: now };
    const diffSec = Math.max(0, Math.floor((now - Number(state.cacheStartedAt || now)) / 1000));
    callPresence.set(key, { sessionStartedAt: now, cacheStartedAt: now });
    persistVoiceSeconds(guildId, userId, diffSec);
    await refreshCallRankBoard(newState.client, guildId);
  }
}

function startVoiceRankFlush(client) {
  if (client.__noxVoiceRankFlushStarted) return;
  client.__noxVoiceRankFlushStarted = true;
  setInterval(async () => {
    const now = Date.now();
    for (const [key, startedAt] of callPresence.entries()) {
      const state = typeof startedAt === "number"
        ? { sessionStartedAt: startedAt, cacheStartedAt: startedAt }
        : (startedAt || { sessionStartedAt: now, cacheStartedAt: now });
      const [guildId, userId] = key.split(":");
      const guild = client.guilds.cache.get(guildId);
      const member = guild?.members?.cache?.get(userId);
      const inCall = Boolean(member?.voice?.channelId);
      if (!guild || !member || member.user?.bot || !inCall) {
        callPresence.delete(key);
        continue;
      }
      const config = getGuildConfig(guildId);
      const callCfg = config.community?.ranks?.call;
      const settings = config.community?.ranks?.settings || {};
      if (!callCfg?.enabled) {
        callPresence.delete(key);
        continue;
      }
      const channel = member?.voice?.channel || null;
      if (!canCountVoice(member, channel, settings)) {
        callPresence.delete(key);
        continue;
      }
      const diffSec = Math.max(0, Math.floor((now - Number(state.cacheStartedAt || now)) / 1000));
      if (!diffSec) continue;
      persistVoiceSeconds(guildId, userId, diffSec);
      callPresence.set(key, { sessionStartedAt: Number(state.sessionStartedAt || now), cacheStartedAt: now });
      await updateCallRankBoard(guild, config).catch(() => null);
    }
  }, 60_000);
}

function getVoiceRankRuntime(guildId, userId) {
  const state = callPresence.get(`${guildId}:${userId}`);
  if (!state) return { sessionSeconds: 0, cacheSeconds: 0 };
  const now = Date.now();
  const normalized = typeof state === "number"
    ? { sessionStartedAt: state, cacheStartedAt: state }
    : state;
  return {
    sessionSeconds: Math.max(0, Math.floor((now - Number(normalized.sessionStartedAt || now)) / 1000)),
    cacheSeconds: Math.max(0, Math.floor((now - Number(normalized.cacheStartedAt || now)) / 1000))
  };
}

module.exports = {
  registerVoiceEvents,
  getVoiceRankRuntime
};

