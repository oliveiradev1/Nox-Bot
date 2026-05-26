const { QueueRepeatMode } = require("discord-player");
const { getQueue } = require("./queue");

async function setLoopMode(message) {
  const queue = await getQueue(message);
  if (!queue?.currentTrack) {
    return message.reply("Não tem nenhuma música tocando para colocar em loop.").catch(() => null);
  }

  const nextMode = queue.repeatMode === QueueRepeatMode.QUEUE ? QueueRepeatMode.OFF : QueueRepeatMode.QUEUE;
  queue.setRepeatMode(nextMode);

  return message.reply(`Loop da fila: **${nextMode === QueueRepeatMode.QUEUE ? "ativado" : "desativado"}**.`).catch(() => null);
}

async function setAutoplayMode(message) {
  const queue = await getQueue(message);
  if (!queue?.currentTrack) {
    return message.reply("Toque uma música primeiro para eu usar ela como referência.").catch(() => null);
  }

  const nextMode = queue.repeatMode === QueueRepeatMode.AUTOPLAY ? QueueRepeatMode.OFF : QueueRepeatMode.AUTOPLAY;
  queue.setRepeatMode(nextMode);

  return message.reply(`Autoplay: **${nextMode === QueueRepeatMode.AUTOPLAY ? "ativado" : "desativado"}**.`).catch(() => null);
}

module.exports = {
  setAutoplayMode,
  setLoopMode
};
