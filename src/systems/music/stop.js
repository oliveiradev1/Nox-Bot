const { getQueue } = require("./queue");

async function stopMusic(message) {
  const queue = await getQueue(message);
  if (!queue) {
    return message.reply("Não tem nenhuma música tocando agora.").catch(() => null);
  }

  queue.delete();
  return message.reply("Musica parada e fila limpa.").catch(() => null);
}

module.exports = {
  stopMusic
};
