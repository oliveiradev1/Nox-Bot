const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { Player, QueueRepeatMode, useQueue } = require("discord-player");
const { DefaultExtractors } = require("@discord-player/extractor");
const { YoutubeiExtractor } = require("discord-player-youtubei");
const { normalizeColor } = require("../utils/discord");

let player = null;
let extractorsReady = false;
let extractorsReadyPromise = null;

async function getMusicPlayer(client) {
  if (!player) {
    player = new Player(client);
    registerPlayerEvents(player);
  }

  if (!extractorsReady && !extractorsReadyPromise) {
    extractorsReadyPromise = loadExtractors(player);
  }

  if (extractorsReadyPromise) {
    await extractorsReadyPromise;
  }

  return player;
}

async function loadExtractors(activePlayer) {
  try {
    await activePlayer.extractors.register(YoutubeiExtractor, {});
    await activePlayer.extractors.loadMulti(DefaultExtractors);
    extractorsReady = true;
  } finally {
    extractorsReadyPromise = null;
  }
}

async function playMusic(message, query, config) {
  const voiceChannel = message.member?.voice?.channel;
  if (!voiceChannel) {
    return message.reply("Entre em uma call primeiro para eu tocar a musica.").catch(() => null);
  }

  const permissions = voiceChannel.permissionsFor(message.guild.members.me);
  if (!permissions?.has(PermissionsBitField.Flags.Connect) || !permissions?.has(PermissionsBitField.Flags.Speak)) {
    return message.reply("Preciso das permissoes de conectar e falar nessa call.").catch(() => null);
  }

  if (!query) {
    return message.reply(`Use: \`${config.prefix}p <link ou nome>\` ou \`${config.prefix}play <link ou nome>\`.`).catch(() => null);
  }

  const musicPlayer = await getMusicPlayer(message.client);
  const result = await musicPlayer.play(voiceChannel, query, {
    nodeOptions: {
      metadata: {
        channel: message.channel,
        requestedBy: message.author,
        color: config.menuColor
      },
      selfDeaf: false,
      leaveOnEmpty: true,
      leaveOnEmptyCooldown: 60_000,
      leaveOnEnd: false,
      leaveOnStop: true
    }
  }).catch(error => ({ error }));

  if (result?.error) {
    return message.reply(`Nao consegui tocar isso agora: \`${cleanError(result.error.message)}\``).catch(() => null);
  }

  const track = result.track;
  const queue = result.queue;
  const description = [
    track ? `Adicionado: **${track.title}**` : "Musica adicionada na fila.",
    queue?.tracks?.size ? `Na fila: **${queue.tracks.size}** musica(s).` : null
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

async function setLoopMode(message, config) {
  await getMusicPlayer(message.client);
  const queue = useQueue(message.guild.id);
  if (!queue?.currentTrack) {
    return message.reply("Nao tem nenhuma musica tocando para colocar em loop.").catch(() => null);
  }

  const nextMode = queue.repeatMode === QueueRepeatMode.QUEUE ? QueueRepeatMode.OFF : QueueRepeatMode.QUEUE;
  queue.setRepeatMode(nextMode);

  return message.reply(`Loop da fila: **${nextMode === QueueRepeatMode.QUEUE ? "ativado" : "desativado"}**.`).catch(() => null);
}

async function setAutoplayMode(message, config) {
  await getMusicPlayer(message.client);
  const queue = useQueue(message.guild.id);
  if (!queue?.currentTrack) {
    return message.reply("Toque uma musica primeiro para eu usar ela como referencia.").catch(() => null);
  }

  const nextMode = queue.repeatMode === QueueRepeatMode.AUTOPLAY ? QueueRepeatMode.OFF : QueueRepeatMode.AUTOPLAY;
  queue.setRepeatMode(nextMode);

  return message.reply(`Autoplay: **${nextMode === QueueRepeatMode.AUTOPLAY ? "ativado" : "desativado"}**.`).catch(() => null);
}

async function stopMusic(message) {
  await getMusicPlayer(message.client);
  const queue = useQueue(message.guild.id);
  if (!queue) {
    return message.reply("Nao tem nenhuma musica tocando agora.").catch(() => null);
  }

  queue.delete();
  return message.reply("Musica parada e fila limpa.").catch(() => null);
}

function registerPlayerEvents(activePlayer) {
  activePlayer.events.on("playerStart", (queue, track) => {
    const metadata = queue.metadata || {};
    const channel = metadata.channel;
    if (!channel?.send) return;

    channel.send({
      embeds: [
        new EmbedBuilder()
          .setTitle("Tocando agora")
          .setColor(normalizeColor(metadata.color))
          .setDescription(`**${track.title}**`)
          .setFooter({ text: metadata.requestedBy ? `Pedido por ${metadata.requestedBy.username}` : "Nox Tweaks" })
      ]
    }).catch(() => null);
  });

  activePlayer.events.on("error", (queue, error) => notifyMusicError(queue, error));
  activePlayer.events.on("playerError", (queue, error) => notifyMusicError(queue, error));
}

function notifyMusicError(queue, error) {
  const channel = queue?.metadata?.channel;
  if (!channel?.send) return;
  channel.send(`Erro no player de musica: \`${cleanError(error?.message || error)}\``).catch(() => null);
}

function cleanError(value) {
  return String(value || "erro desconhecido").replace(/`/g, "'").slice(0, 180);
}

module.exports = {
  playMusic,
  setAutoplayMode,
  setLoopMode,
  stopMusic
};
