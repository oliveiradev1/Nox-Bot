function toggleWelcome(cfg) {
  cfg.welcome.enabled = !cfg.welcome.enabled;
}

function toggleWelcomeMode(cfg) {
  cfg.welcome.mode = cfg.welcome.mode === "Embed" ? "Normal" : "Embed";
}

function toggleWelcomeDm(cfg) {
  cfg.welcome.dmEnabled = !cfg.welcome.dmEnabled;
}

function setWelcomeChannel(cfg, channelId) {
  cfg.welcome.channelId = channelId || null;
}

function setWelcomeMessage(cfg, message) {
  cfg.welcome.message = message || "Bem-vindo {member} ao {servername}!";
}

function setWelcomeDeleteAfter(cfg, seconds) {
  cfg.welcome.deleteAfter = seconds;
}

function setWelcomeImage(cfg, imageUrl) {
  cfg.welcome.image = imageUrl || null;
}

function resetWelcomeMessage(cfg) {
  cfg.welcome.message = "Bem-vindo {member} ao {servername}!";
}

function resetWelcomeChannel(cfg) {
  cfg.welcome.channelId = null;
}

module.exports = {
  toggleWelcome,
  toggleWelcomeMode,
  toggleWelcomeDm,
  setWelcomeChannel,
  setWelcomeMessage,
  setWelcomeDeleteAfter,
  setWelcomeImage,
  resetWelcomeMessage,
  resetWelcomeChannel
};

