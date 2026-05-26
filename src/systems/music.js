const { playMusic } = require("./music/play");
const { setAutoplayMode, setLoopMode } = require("./music/modes");
const { stopMusic } = require("./music/stop");
const { handleMusicVoiceStateUpdate } = require("./music/voiceMonitor");

module.exports = {
  handleMusicVoiceStateUpdate,
  playMusic,
  setAutoplayMode,
  setLoopMode,
  stopMusic
};

