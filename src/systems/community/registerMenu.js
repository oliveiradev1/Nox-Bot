const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityRegisterMenu(config, r) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:register:toggle").setLabel(r.enabled ? "Desativar" : "Ativar").setStyle(r.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:register:manual").setLabel("Configurar Registro (Manual)").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:auto").setLabel("Configurar Registro (Automático)").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:logChannel").setLabel("Definir Canal de Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:addRole").setLabel("Adicionar Cargo (Registrador)").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:removeRole").setLabel("Remover Cargo (Registrador)").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:leader").setLabel("Definir Cargo Líder").setStyle(ButtonStyle.Secondary)
  );
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:register:setup").setLabel("Configurar Registro").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:register:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:register:resetRecords").setLabel("Resetar Registros").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [new EmbedBuilder().setTitle("Central de Configurações - Registro").setColor(normalizeColor(config.menuColor)).setDescription(`Status: ${r.enabled ? "Ativado" : "Desativado"}`)], components: [row1, row2, row3] };
}

module.exports = { communityRegisterMenu };
