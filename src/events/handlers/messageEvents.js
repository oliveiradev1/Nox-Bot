const { getGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed } = require("../../utils/logs");
const { handleMessageCreate } = require("../../handlers/commands");

function registerMessageEvents(client) {
  client.on("messageCreate", handleMessageCreate);

  client.on("messageDelete", async (message) => {
    if (!message.guild || message.partial || !message.author || message.author.bot) return;
    const config = getGuildConfig(message.guild.id);
    await sendLog(message.guild, "messageDelete", userLogEmbed("Mensagem apagada", message.member || message.author, [
      `Canal: ${message.channel}`,
      `Conteúdo: ${message.cleanContent ? `\`${message.cleanContent.slice(0, 900)}\`` : "`sem conteúdo`"}`
    ], config.menuColor));
  });

  client.on("messageUpdate", async (oldMessage, newMessage) => {
    if (!newMessage.guild || oldMessage.partial || newMessage.partial) return;
    const author = newMessage.author || oldMessage.author;
    if (!author || author.bot) return;
    const before = oldMessage.cleanContent || oldMessage.content || "";
    const after = newMessage.cleanContent || newMessage.content || "";
    if (!before && !after) return;
    if (before === after) return;
    const config = getGuildConfig(newMessage.guild.id);
    await sendLog(newMessage.guild, "messageUpdate", userLogEmbed("Mensagem editada", newMessage.member || author, [
      `Canal: ${newMessage.channel}`,
      `Antes: ${before ? `\`${before.slice(0, 500)}\`` : "`vazio`"}`,
      `Depois: ${after ? `\`${after.slice(0, 500)}\`` : "`vazio`"}`
    ], config.menuColor));
  });

  client.on("messageCreate", async (message) => {
    if (!message.guild || message.author.bot) return;
    const config = getGuildConfig(message.guild.id);
    if (config.autoReactions?.enabled) {
      for (const item of config.autoReactions.items || []) {
        if (item.channelId && item.channelId !== message.channel.id) continue;
        for (const emoji of item.emojis || []) await message.react(emoji).catch(() => null);
      }
    }
    if (config.userReactions?.enabled) {
      const allowedChannels = config.userReactions.channels || [];
      const emojis = config.userReactions.users?.[message.author.id] || [];
      if (emojis.length && (!allowedChannels.length || allowedChannels.includes(message.channel.id))) {
        for (const emoji of emojis) await message.react(emoji).catch(() => null);
      }
    }
  });
}

module.exports = {
  registerMessageEvents
};

