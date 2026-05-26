const { useQueue } = require("discord-player");
const { getMusicPlayer } = require("./player");

async function stopMusic(message) {
  await getMusicPlayer(message.client);
  const queue = useQueue(message.guild.id);
  if (!queue) {
    return message.reply("Não tem nenhuma musica tocando agora.").catch(() => null);
  }

  queue.delete();
  return message.reply("Musica parada e fila limpa.").catch(() => null);
}

module.exports = {
  stopMusic
};

