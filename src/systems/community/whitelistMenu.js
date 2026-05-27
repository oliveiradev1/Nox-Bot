const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityWhitelistMenu(config, w) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:whitelist:toggle").setLabel(w.enabled ? "Desativar" : "Ativar").setStyle(w.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:whitelist:code").setLabel("Modo Código").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:channels").setLabel("Configurar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:approvedRole").setLabel("Definir Cargo Aprovado").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:whitelist:addRole").setLabel("Adicionar Cargo").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:removeRole").setLabel("Remover Cargo").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:whitelist:embed").setLabel("Configurar Embed").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:whitelist:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [new EmbedBuilder().setTitle("Painel de Whitelist").setColor(normalizeColor(config.menuColor)).setDescription(`Status: ${w.enabled ? "Ativado" : "Desativado"}`)], components: [row1, row2] };
}

module.exports = { communityWhitelistMenu };
