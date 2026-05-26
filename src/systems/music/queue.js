const { getMusicPlayer, getMusicPlayerIfReady } = require("./player");

function getQueueIfReady(guildId) {
  const player = getMusicPlayerIfReady();
  return player?.nodes?.get?.(guildId) || null;
}

async function getQueue(message) {
  const player = await getMusicPlayer(message.client);
  return player?.nodes?.get?.(message.guild.id) || null;
}

module.exports = {
  getQueue,
  getQueueIfReady
};
