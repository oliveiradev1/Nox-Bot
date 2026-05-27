function toggleAutoRole(cfg) {
  cfg.autoRole.enabled = !cfg.autoRole.enabled;
}

function setMemberRole(cfg, roleId) {
  cfg.autoRole.roleId = roleId || null;
}

function setBotRole(cfg, roleId) {
  cfg.autoRole.botRoleId = roleId || null;
  cfg.autoRole.includeBots = Boolean(roleId);
}

function setBoosterRole(cfg, roleId) {
  cfg.autoRole.boosterRoleId = roleId || null;
}

module.exports = {
  toggleAutoRole,
  setMemberRole,
  setBotRole,
  setBoosterRole
};

