const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder } = require("discord.js");
const { getGuildConfig, saveGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed } = require("../../utils/logs");
const { normalizeColor } = require("../../utils/discord");
const { handleMessageCreate } = require("../../handlers/commands");

function hasRankRole(member, settings) {
  const roleIds = (settings?.roleTimes || []).map(item => item?.roleId).filter(Boolean);
  if (!roleIds.length) return true;
  return member?.roles?.cache?.some?.(role => roleIds.includes(role.id)) || false;
}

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
    const ranks = config.community?.ranks?.chat;
    const settings = config.community?.ranks?.settings || {};
    const channelAllowed = !ranks?.channelIds?.length || ranks.channelIds.includes(message.channel.id);
    const roleAllowed = hasRankRole(message.member, settings);
    if (ranks?.enabled && channelAllowed && roleAllowed) {
      saveGuildConfig(message.guild.id, cfg => {
        cfg.community = cfg.community || {};
        cfg.community.ranks = cfg.community.ranks || {};
        cfg.community.ranks.chat = cfg.community.ranks.chat || { enabled: false, channelIds: [], logChannelId: null, messagesPerLevel: 100, users: {} };
        cfg.community.ranks.chat.users = cfg.community.ranks.chat.users || {};
        const row = cfg.community.ranks.chat.users[message.author.id] || { messages: 0, level: 0 };
        row.messages = Number(row.messages || 0) + 1;
        const perLevel = Math.max(1, Number(cfg.community.ranks.chat.messagesPerLevel) || 100);
        row.level = Math.floor(row.messages / perLevel);
        cfg.community.ranks.chat.users[message.author.id] = row;
      });
    }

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

    const suggestion = config.community?.suggestion;
    if (suggestion?.enabled && suggestion.channelId && message.channel.id === suggestion.channelId && message.content?.trim()) {
      const createdAt = Math.floor(Date.now() / 1000);
      const embed = new EmbedBuilder()
        .setColor(normalizeColor(config.menuColor))
        .setAuthor({ name: message.member?.displayName || message.author.username, iconURL: message.author.displayAvatarURL?.({ size: 128 }) || null })
        .setDescription([
          "**Usuário(a)**",
          `${message.author} (\`${message.author.id}\`)`,
          "",
          "**Sugestão**",
          message.content.slice(0, 1000),
          "",
          "**Data**",
          `<t:${createdAt}:R>`
        ].join("\n"))
        .setFooter({ text: "Vote abaixo" })
        .setTimestamp();
      const botMsg = await message.channel.send({
        embeds: [embed],
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("community:suggestion:vote:up:pending").setLabel("👍 (0.0%)").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("community:suggestion:vote:down:pending").setLabel("👎 (0.0%)").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("community:suggestion:info:pending").setLabel("Info").setStyle(ButtonStyle.Secondary)
        )]
      }).catch(() => null);
      if (!botMsg) return;

      saveGuildConfig(message.guild.id, cfg => {
        cfg.community = cfg.community || {};
        cfg.community.suggestion = cfg.community.suggestion || { enabled: false, channelId: null, votes: {} };
        cfg.community.suggestion.votes = cfg.community.suggestion.votes || {};
        cfg.community.suggestion.votes[botMsg.id] = {
          messageId: botMsg.id,
          suggestionAuthorId: message.author.id,
          positiveUserIds: [],
          negativeUserIds: [],
          createdAt: Date.now()
        };
      });

      const voteRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`community:suggestion:vote:up:${botMsg.id}`).setLabel("👍 (0.0%)").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`community:suggestion:vote:down:${botMsg.id}`).setLabel("👎 (0.0%)").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`community:suggestion:info:${botMsg.id}`).setLabel("Info").setStyle(ButtonStyle.Secondary)
      );
      await botMsg.edit({ components: [voteRow] }).catch(() => null);

      if (message.channel.threads) {
        const thread = await message.channel.threads.create({
          name: `Sugestão de - ${message.member?.displayName || message.author.username}`,
          startMessage: botMsg.id,
          autoArchiveDuration: 1440,
          type: ChannelType.PublicThread,
          reason: "Tópico automático de sugestão"
        }).catch(() => null);
        if (thread) {
          await thread.send(`${message.author}, sua sugestão foi enviada com sucesso!\n\nAguarde a análise da equipe de moderação.\n\nVocê pode acompanhar os votos e discussões aqui neste tópico.`).catch(() => null);
        }
      }

      await message.delete().catch(() => null);
    }
  });
}

module.exports = {
  registerMessageEvents
};

