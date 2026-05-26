const { getGuildConfig } = require("../database/guildStore");
const { updateBotPresence } = require("../utils/presence");
const { registerInteractionEvents } = require("./handlers/interactionEvents");
const { registerMessageEvents } = require("./handlers/messageEvents");
const { registerVoiceEvents } = require("./handlers/voiceEvents");
const { registerMemberEvents } = require("./handlers/memberEvents");
const { registerModerationEvents } = require("./handlers/moderationEvents");
const { registerAuditEvents } = require("./handlers/auditEvents");
const { startSchedulers } = require("./handlers/schedulers");
const { getMusicPlayer } = require("../systems/music/player");

function registerEvents(client) {
  client.once("clientReady", async () => {
    const firstGuild = client.guilds.cache.first();
    const config = firstGuild ? getGuildConfig(firstGuild.id) : { prefix: "nt!" };
    updateBotPresence(client, config.prefix);
    startSchedulers(client);
    await getMusicPlayer(client).catch(error => {
      console.error("Falha ao inicializar player de música:", error?.message || error);
    });
    console.log(`Online como ${client.user.tag}`);
  });

  registerMessageEvents(client);
  registerInteractionEvents(client);
  registerVoiceEvents(client);
  registerMemberEvents(client);
  registerModerationEvents(client);
  registerAuditEvents(client);

  client.on("error", error => console.error("Erro no cliente Discord:", error));
  client.on("shardError", error => console.error("Erro no shard Discord:", error));
}

module.exports = {
  registerEvents
};

