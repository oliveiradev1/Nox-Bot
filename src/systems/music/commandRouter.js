const { playMusic, setAutoplayMode, setLoopMode, stopMusic } = require("../music");

async function handleMusicCommand({ message, config, cmd, command }) {
  if (cmd === "p" || cmd === "play") {
    const query = message.content.slice(config.prefix.length + command.length).trim();
    await playMusic(message, query, config);
    return true;
  }

  if (cmd === "loop") {
    await setLoopMode(message, config);
    return true;
  }

  if (cmd === "autoplay") {
    await setAutoplayMode(message, config);
    return true;
  }

  if (cmd === "stop") {
    await stopMusic(message);
    return true;
  }

  return false;
}

module.exports = {
  handleMusicCommand
};

