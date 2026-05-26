const { getQueue } = require("./queue");

async function stopMusic(message) {
  const queue = await getQueue(message);
  if (!queue) {
    return message.reply("Nao tem nenhuma musica tocando agora.").catch(() => null);
  }

  queue.delete();
  return message.reply("Musica parada e fila limpa.").catch(() => null);
}

module.exports = {
  stopMusic
};
