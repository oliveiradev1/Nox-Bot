function toggleAutoReactions(cfg) {
  cfg.autoReactions.enabled = !cfg.autoReactions.enabled;
}

function addAutoReaction(cfg, channelId, emojis) {
  cfg.autoReactions.items = cfg.autoReactions.items || [];
  cfg.autoReactions.items.push({ channelId, emojis });
  cfg.autoReactions.items = cfg.autoReactions.items.slice(-20);
  cfg.autoReactions.enabled = true;
}

function clearAutoReactions(cfg) {
  cfg.autoReactions.items = [];
}

function toggleUserReactions(cfg) {
  cfg.userReactions.enabled = !cfg.userReactions.enabled;
}

function setUserReactionChannels(cfg, channels) {
  cfg.userReactions.channels = channels;
}

function setUserReactionEmojis(cfg, userId, emojis) {
  cfg.userReactions.users = cfg.userReactions.users || {};
  cfg.userReactions.users[userId] = emojis;
  cfg.userReactions.enabled = true;
}

module.exports = {
  toggleAutoReactions,
  addAutoReaction,
  clearAutoReactions,
  toggleUserReactions,
  setUserReactionChannels,
  setUserReactionEmojis
};

