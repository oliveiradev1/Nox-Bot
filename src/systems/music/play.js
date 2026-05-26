const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { QueryType } = require("discord-player");
const { normalizeColor } = require("../../utils/discord");
const { getMusicPlayer } = require("./player");
const { cleanError } = require("./utils");
const { EMPTY_CHANNEL_TIMEOUT_MS } = require("./constants");

async function playMusic(message, query, config) {
  const voiceChannel = message.member?.voice?.channel;
  if (!voiceChannel) {
    return message.reply("Entre em uma call primeiro para eu tocar a música.").catch(() => null);
  }

  const permissions = voiceChannel.permissionsFor(message.guild.members.me);
  if (!permissions?.has(PermissionsBitField.Flags.Connect) || !permissions?.has(PermissionsBitField.Flags.Speak)) {
    return message.reply("Preciso das permissoes de conectar e falar nessa call.").catch(() => null);
  }

  if (!query) {
    return message.reply(`Use: \`${config.prefix}p <link ou nome>\` ou \`${config.prefix}play <link ou nome>\`.`).catch(() => null);
  }

  const musicPlayer = await getMusicPlayer(message.client);
  const isUrlQuery = /^https?:\/\//i.test(query);
  const searchEngine = isUrlQuery ? QueryType.AUTO : QueryType.YOUTUBE_SEARCH;

  const result = await musicPlayer.play(voiceChannel, query, {
    searchEngine,
    fallbackSearchEngine: QueryType.YOUTUBE_SEARCH,
    nodeOptions: {
      metadata: {
        channel: message.channel,
        requestedBy: message.author,
        color: config.menuColor
      },
      selfDeaf: false,
      bufferingTimeout: 12_000,
      leaveOnEmpty: false,
      leaveOnEmptyCooldown: EMPTY_CHANNEL_TIMEOUT_MS,
      leaveOnEnd: false,
      leaveOnStop: false,
      verifyFallbackStream: true
    }
  }).catch(error => ({ error }));

  if (result?.error) {
    return message.reply(`Não consegui tocar isso agora: \`${cleanError(result.error.message)}\``).catch(() => null);
  }

  const track = result.track;
  const queue = result.queue;
  const description = [
    track ? `Adicionado: **${track.title}**` : "Musica adicionada na fila.",
    queue?.tracks?.size ? `Na fila: **${queue.tracks.size}** música(s).` : null
  ].filter(Boolean).join("\n");

  return message.reply({
    embeds: [
      new EmbedBuilder()
        .setTitle("Musica")
        .setColor(normalizeColor(config.menuColor))
        .setDescription(description)
        .setFooter({ text: `Pedido por ${message.author.username}` })
        .setTimestamp()
    ]
  }).catch(() => null);
}

module.exports = {
  playMusic
};
