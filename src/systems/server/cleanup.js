function toggleCleanup(cfg) {
  cfg.messageCleanup.enabled = !cfg.messageCleanup.enabled;
}

function setCleanupTargets(cfg, targets) {
  cfg.messageCleanup.targets = targets;
  if (!targets.length) cfg.messageCleanup.enabled = false;
}

function setCleanupTime(cfg, time) {
  cfg.messageCleanup.time = time;
  cfg.messageCleanup.lastRunDate = null;
}

function setCleanupWarningEmbed(cfg, warningEmbed) {
  cfg.messageCleanup.warningEmbed = warningEmbed;
}

function resetCleanup(cfg) {
  cfg.messageCleanup.enabled = false;
  cfg.messageCleanup.targets = [];
  cfg.messageCleanup.time = "03:00";
  cfg.messageCleanup.warningEmbed = {
    title: "Limpeza de mensagens",
    description: "Este canal será limpo em 10 segundos.",
    color: "#2B6CFF",
    image: null,
    thumbnail: null,
    footer: "Nox Tweaks"
  };
  cfg.messageCleanup.lastRunDate = null;
}

module.exports = {
  toggleCleanup,
  setCleanupTargets,
  setCleanupTime,
  setCleanupWarningEmbed,
  resetCleanup
};

