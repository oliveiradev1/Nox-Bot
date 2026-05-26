const { Player } = require("discord-player");
const { DefaultExtractors } = require("@discord-player/extractor");
const { YoutubeiExtractor } = require("discord-player-youtubei");
const { registerPlayerEvents } = require("./events");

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
    await activePlayer.extractors.loadMulti(DefaultExtractors);
    const youtubeiEnabled = String(process.env.ENABLE_YOUTUBEI || "").toLowerCase() === "true";
    if (youtubeiEnabled) {
      await activePlayer.extractors.register(YoutubeiExtractor, {}).catch(error => {
        console.warn("Nao foi possivel registrar YoutubeiExtractor:", error?.message || error);
      });
    }
    extractorsReady = true;
  } finally {
    extractorsReadyPromise = null;
  }
}

module.exports = {
  getMusicPlayer,
  getMusicPlayerIfReady
};

function getMusicPlayerIfReady() {
  return player;
}

