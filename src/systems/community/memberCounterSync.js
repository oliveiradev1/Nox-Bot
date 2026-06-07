const { getGuildConfig, saveGuildConfig } = require("../../database/guildStore");
const { buildMemberCounterTopic, defaultMemberCounterConfig } = require("./memberCounter");

async function syncCommunityMemberCounter(guild) {
  const config = getGuildConfig(guild.id);
  const counter = config.community?.memberCounter || {};
  if (!counter.enabled || !counter.channelId) return false;

  const channel = guild.channels.cache.get(counter.channelId);
  if (!channel?.isTextBased?.() || typeof channel.setTopic !== "function") return false;

  const topic = buildMemberCounterTopic(config, guild.memberCount ?? guild.approximateMemberCount ?? 0);
  if (!topic) return false;
  if (String(channel.topic || "").trim() === topic) return true;

  const updatedChannel = await channel.setTopic(topic).catch(() => null);
  if (!updatedChannel && String(channel.topic || "").trim() !== topic) return false;
  saveGuildConfig(guild.id, cfg => {
    cfg.community = cfg.community || {};
    cfg.community.memberCounter = cfg.community.memberCounter || defaultMemberCounterConfig();
    cfg.community.memberCounter.lastUpdatedAt = Date.now();
  });
  return true;
}

module.exports = {
  syncCommunityMemberCounter
};
