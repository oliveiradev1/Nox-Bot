const { EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");
const { cleanError, isAbortError } = require("./utils");

function sendNowPlayingEmbed(queue, track) {
  const metadata = queue.metadata || {};
  const channel = metadata.channel;
  if (!channel?.send) return;

  const artist = track?.author ? `\n**Artista:** ${track.author}` : "";
  channel.send({
    embeds: [
      new EmbedBuilder()
        .setColor(normalizeColor(metadata.color))
        .setDescription(`Started playing **${track.title}**${artist}`)
        .setFooter({ text: metadata.requestedBy ? `Pedido por ${metadata.requestedBy.username}` : "Nox Tweaks" })
        .setTimestamp()
    ]
  }).catch(() => null);
}

function notifyMusicError(queue, error) {
  if (isAbortError(error)) return;
  const channel = queue?.metadata?.channel;
  if (!channel?.send) return;
  channel.send(`Erro no player de música: \`${cleanError(error?.message || error)}\``).catch(() => null);
}

module.exports = {
  notifyMusicError,
  sendNowPlayingEmbed
};

