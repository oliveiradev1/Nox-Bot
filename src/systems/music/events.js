const { notifyMusicError, sendNowPlayingEmbed } = require("./notifier");

function registerPlayerEvents(activePlayer) {
  activePlayer.events.on("playerStart", (queue, track) => {
    sendNowPlayingEmbed(queue, track);
  });

  activePlayer.events.on("error", (queue, error) => notifyMusicError(queue, error));
  activePlayer.events.on("playerError", (queue, error) => notifyMusicError(queue, error));
}

module.exports = {
  registerPlayerEvents
};

