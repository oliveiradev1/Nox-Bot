const { getGuildConfig } = require("../database/guildStore");

function hasMenuAccess(member) {
  const config = getGuildConfig(member.guild.id);
  return config.menuUsers.includes(member.id);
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
  hasMenuAccess,
  isTicketStaff
};
