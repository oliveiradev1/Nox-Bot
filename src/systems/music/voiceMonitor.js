const { getGuildConfig } = require("../../database/guildStore");
const { EMPTY_CHANNEL_TIMEOUT_MS } = require("./constants");
const { getQueueIfReady } = require("./queue");

const leaveTimers = new Map();

function handleMusicVoiceStateUpdate(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;

  const queue = getQueueIfReady(guild.id);
  if (!queue) {
    clearLeaveTimer(guild.id);
    return;
  }

  const botChannel = guild.members.me?.voice?.channel;
  if (!botChannel) {
    clearLeaveTimer(guild.id);
    return;
  }

  const changedBotChannel = oldState.channelId === botChannel.id || newState.channelId === botChannel.id;
  if (!changedBotChannel) return;

  const humansInChannel = botChannel.members.filter(member => !member.user.bot).size;
  if (humansInChannel > 0) {
    clearLeaveTimer(guild.id);
    return;
  }

  const config = getGuildConfig(guild.id);
  const isBotCallChannel = config.call24h?.channelId && config.call24h.channelId === botChannel.id;
  if (isBotCallChannel) {
    clearLeaveTimer(guild.id);
    queue.node.stop();
    return;
  }

  scheduleQueueLeave(guild.id, botChannel.id);
}

function scheduleQueueLeave(guildId, channelId) {
  if (leaveTimers.has(guildId)) return;

  const timer = setTimeout(() => {
    leaveTimers.delete(guildId);
    const queue = getQueueIfReady(guildId);
    if (!queue) return;

    const currentChannelId = queue.channel?.id || queue.connection?.channelId || null;
    if (currentChannelId !== channelId) return;

    const humansInChannel = queue.channel?.members?.filter(member => !member.user.bot)?.size || 0;
    if (humansInChannel > 0) return;
    queue.delete();
  }, EMPTY_CHANNEL_TIMEOUT_MS);

  leaveTimers.set(guildId, timer);
}

function clearLeaveTimer(guildId) {
  const timer = leaveTimers.get(guildId);
  if (timer) clearTimeout(timer);
  leaveTimers.delete(guildId);
}

module.exports = {
  handleMusicVoiceStateUpdate
};
