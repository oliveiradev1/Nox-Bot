const { handleInteractionCreate } = require("../../handlers/interactions");

function registerInteractionEvents(client) {
  client.on("interactionCreate", handleInteractionCreate);
}

module.exports = {
  registerInteractionEvents
};

