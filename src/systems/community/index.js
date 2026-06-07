const { communityMenu } = require("./mainMenu");
const { communityWhitelistMenu, communityWhitelistQuestionsMenu, communityWhitelistEmbedMenu } = require("./whitelistMenu");
const {
  communityRegisterMenu,
  communityRegisterManualMenu,
  communityRegisterAutoMenu,
  communityRegisterPagesMenu,
  communityRegisterEmbedMenu
} = require("./registerMenu");
const { communitySuggestionMenu } = require("./suggestionMenu");
const { communityGiveawayMenu, communityGiveawayRequirementsMenu, communityGiveawayEmbedMenu } = require("./giveawayMenu");
const { communityStaffScoreMenu, communityStaffScoreAreaTypeMenu, communityStaffScoreEmbedMenu } = require("./staffScoreMenu");
const { communityProfileBadgeMenu } = require("./profileBadgeMenu");
const { communityMemberCounterMenu } = require("./memberCounterMenu");
const { communitySoonMenu } = require("./soonMenu");
const {
  communityRanksMenu,
  communityRanksChatMenu,
  communityRanksCallMenu,
  communityRanksSettingsMenu,
  communityRanksUserPanelMenu,
  communityRanksLevelUpMenu
} = require("./ranksMenus");

function communitySectionMenu(config, section, panelHeader, botUser = null) {
  const c = config.community || {};
  if (section === "home") return communityMenu(config, null, null, panelHeader);
  if (section === "whitelist") return communityWhitelistMenu(config, c.whitelist || {});
  if (section === "whitelist_questions") return communityWhitelistQuestionsMenu(config, c.whitelist || {});
  if (section === "whitelist_embed") return communityWhitelistEmbedMenu(config, c.whitelist || {});
  if (section === "register") return communityRegisterMenu(config, c.register || {}, botUser);
  if (section === "register_manual") return communityRegisterManualMenu(config, c.register || {}, botUser);
  if (section === "register_auto") return communityRegisterAutoMenu(config, c.register || {}, botUser);
  if (section === "register_pages") return communityRegisterPagesMenu(config, c.register || {}, botUser);
  if (section === "register_embed") return communityRegisterEmbedMenu(config, c.register || {}, botUser);
  if (section === "suggestion") return communitySuggestionMenu(config, c.suggestion || {});
  if (section === "giveaway") return communityGiveawayMenu(config, c.giveaway || {});
  if (section === "giveaway_requirements") return communityGiveawayRequirementsMenu(config, c.giveaway || {});
  if (section === "giveaway_embed") return communityGiveawayEmbedMenu(config, c.giveaway || {});
  if (section === "memberCounter") return communityMemberCounterMenu(config, c.memberCounter || {});
  if (section === "staffScore") return communityStaffScoreMenu(config, c.staffScore || {});
  if (section === "staffScore_areaType") return communityStaffScoreAreaTypeMenu(config, c.staffScore || {});
  if (section === "staffScore_embed") return communityStaffScoreEmbedMenu(config, c.staffScore || {});
  if (section === "ranks") return communityRanksMenu(config, botUser);
  if (section === "ranks_chat") return communityRanksChatMenu(config, c.ranks || {});
  if (section === "ranks_call") return communityRanksCallMenu(config, c.ranks || {});
  if (section === "ranks_settings") return communityRanksSettingsMenu(config, c.ranks || {});
  if (section === "ranks_userpanel") return communityRanksUserPanelMenu(config, c.ranks || {});
  if (section === "ranks_levelup") return communityRanksLevelUpMenu(config, c.ranks || {});
  if (section === "profile_badges") return communityProfileBadgeMenu(config, c.profileBadges || {}, panelHeader);
  return communitySoonMenu(config, section);
}

module.exports = {
  communityMenu,
  communitySectionMenu
};
