const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityGiveawayMenu(config, g) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:giveaway:fake").setLabel("Sorteio Fake").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:duration").setLabel("Duração").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:winners").setLabel("Ganhadores").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:channel").setLabel("Canal").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:giveaway:requirements").setLabel("Requisitos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:embed").setLabel("Configurar Embed").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:reset").setLabel("Resetar Sorteio").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [new EmbedBuilder().setTitle("Central de Configurações - Sorteio").setColor(normalizeColor(config.menuColor)).setDescription(`Ganhadores: ${Number(g.winners) || 0}`)], components: [row1, row2] };
}

module.exports = { communityGiveawayMenu };
