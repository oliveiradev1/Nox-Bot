const { getGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed } = require("../../utils/logs");
const { handleMusicVoiceStateUpdate } = require("../../systems/music");

function registerVoiceEvents(client) {
  client.on("voiceStateUpdate", async (oldState, newState) => {
    handleMusicVoiceStateUpdate(oldState, newState);

    if (!oldState.channelId && newState.channelId) {
      const config = getGuildConfig(newState.guild.id);
      return sendLog(newState.guild, "voiceTraffic", userLogEmbed("Entrou em call", newState.member, [
        `Canal: <#${newState.channelId}>`,
        `Entrada: <t:${Math.floor(Date.now() / 1000)}:T>`
      ], config.menuColor));
    }
    if (oldState.channelId && !newState.channelId) {
      const config = getGuildConfig(oldState.guild.id);
      return sendLog(oldState.guild, "voiceTraffic", userLogEmbed("Saiu de call", oldState.member, [
        `Canal: <#${oldState.channelId}>`,
        `Saida: <t:${Math.floor(Date.now() / 1000)}:T>`
      ], config.menuColor));
    }
    if (oldState.channelId !== newState.channelId) {
      const config = getGuildConfig(newState.guild.id);
      return sendLog(newState.guild, "voiceTraffic", userLogEmbed("Moveu de call", newState.member, [
        `Antes: <#${oldState.channelId}>`,
        `Depois: <#${newState.channelId}>`,
        `Horário: <t:${Math.floor(Date.now() / 1000)}:T>`
      ], config.menuColor));
    }
  });
}

module.exports = {
  registerVoiceEvents
};

