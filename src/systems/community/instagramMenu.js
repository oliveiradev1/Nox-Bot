const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityInstagramMenu(config, i) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:instagram:channels").setLabel("Definir Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:instagram:verifiedRole").setLabel("Definir Cargo de Verificado").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:instagram:addRole").setLabel("Adicionar cargo").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:instagram:removeRole").setLabel("Remover cargo").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:instagram:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:instagram:embed").setLabel("Configurar Embed").setStyle(ButtonStyle.Primary)
  );
  return { embeds: [new EmbedBuilder().setTitle("Painel de Verificação (Instagram)").setColor(normalizeColor(config.menuColor)).setDescription(`Canal: ${i.channelId ? `<#${i.channelId}>` : "Não definido"}`)], components: [row1, row2] };
}

module.exports = { communityInstagramMenu };
