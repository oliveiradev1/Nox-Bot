const { QueueRepeatMode } = require("discord-player");
const { getQueue } = require("./queue");

async function setLoopMode(message) {
  const queue = await getQueue(message);
  if (!queue?.currentTrack) {
    return message.reply("Nao tem nenhuma musica tocando para colocar em loop.").catch(() => null);
  }

  const nextMode = queue.repeatMode === QueueRepeatMode.QUEUE ? QueueRepeatMode.OFF : QueueRepeatMode.QUEUE;
  queue.setRepeatMode(nextMode);

  return message.reply(`Loop da fila: **${nextMode === QueueRepeatMode.QUEUE ? "ativado" : "desativado"}**.`).catch(() => null);
}

async function setAutoplayMode(message) {
  const queue = await getQueue(message);
  if (!queue?.currentTrack) {
    return message.reply("Toque uma musica primeiro para eu usar ela como referencia.").catch(() => null);
  }

  const nextMode = queue.repeatMode === QueueRepeatMode.AUTOPLAY ? QueueRepeatMode.OFF : QueueRepeatMode.AUTOPLAY;
  queue.setRepeatMode(nextMode);

  return message.reply(`Autoplay: **${nextMode === QueueRepeatMode.AUTOPLAY ? "ativado" : "desativado"}**.`).catch(() => null);
}

module.exports = {
  setAutoplayMode,
  setLoopMode
};
