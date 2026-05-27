const { communityMenu } = require("./mainMenu");
const { communityWhitelistMenu } = require("./whitelistMenu");
const { communityRegisterMenu } = require("./registerMenu");
const { communitySuggestionMenu } = require("./suggestionMenu");
const { communityGiveawayMenu } = require("./giveawayMenu");
const { communityInstagramMenu } = require("./instagramMenu");
const { communitySoonMenu } = require("./soonMenu");
const {
  communityRanksMenu,
  communityRanksChatMenu,
  communityRanksCallMenu,
  communityRanksSettingsMenu,
  communityRanksUserPanelMenu,
  communityRanksLevelUpMenu
} = require("./ranksMenus");

function communitySectionMenu(config, section, panelHeader) {
  const c = config.community || {};
  if (section === "home") return communityMenu(config, null, null, panelHeader);
  if (section === "whitelist") return communityWhitelistMenu(config, c.whitelist || {});
  if (section === "register") return communityRegisterMenu(config, c.register || {});
  if (section === "suggestion") return communitySuggestionMenu(config, c.suggestion || {});
  if (section === "giveaway") return communityGiveawayMenu(config, c.giveaway || {});
  if (section === "instagramVerification") return communityInstagramMenu(config, c.instagramVerification || {});
  if (section === "ranks") return communityRanksMenu(config);
  if (section === "ranks_chat") return communityRanksChatMenu(config, c.ranks || {});
  if (section === "ranks_call") return communityRanksCallMenu(config, c.ranks || {});
  if (section === "ranks_settings") return communityRanksSettingsMenu(config, c.ranks || {});
  if (section === "ranks_userpanel") return communityRanksUserPanelMenu(config, c.ranks || {});
  if (section === "ranks_levelup") return communityRanksLevelUpMenu(config, c.ranks || {});
  return communitySoonMenu(config, section);
}

module.exports = {
  communityMenu,
  communitySectionMenu
};

