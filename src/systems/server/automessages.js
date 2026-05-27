function toggleAutoMessages(cfg) {
  cfg.autoMessages.enabled = !cfg.autoMessages.enabled;
}

function addAutoMessage(cfg, item) {
  cfg.autoMessages.items = cfg.autoMessages.items || [];
  cfg.autoMessages.items.push(item);
  cfg.autoMessages.items = cfg.autoMessages.items.slice(-10);
  cfg.autoMessages.selectedItemId = item.id;
  cfg.autoMessages.enabled = true;
}

function resetAutoMessages(cfg) {
  cfg.autoMessages.items = [];
  cfg.autoMessages.selectedItemId = null;
}

module.exports = {
  toggleAutoMessages,
  addAutoMessage,
  resetAutoMessages
};

