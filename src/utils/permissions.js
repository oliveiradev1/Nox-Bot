const { getGuildConfig } = require("../database/guildStore");

function hasMenuAccess(member) {
  const config = getGuildConfig(member.guild.id);
  return config.menuUsers.includes(member.id);
}

function hasSalesAccess(member) {
  const config = getGuildConfig(member.guild.id);
  if (config.menuUsers.includes(member.id)) return true;
  const roles = config.sales?.managerRoleIds || [];
  return roles.some(roleId => member.roles.cache.has(roleId));
}

function isTicketStaff(member, config, panelId = null) {
  const panels = config.ticketPanels || {};
  const panel = panelId ? panels[panelId] : null;
  const roleIds = panel
    ? [...(panel.staffRoleIds || []), panel.staffRoleId].filter(Boolean)
    : [config.ticket.staffRoleId].filter(Boolean);
  return roleIds.some(roleId => member.roles.cache.has(roleId));
}

module.exports = {
  hasSalesAccess,
  hasMenuAccess,
  isTicketStaff
};

