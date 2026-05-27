const { ActionRowBuilder, StringSelectMenuBuilder } = require("discord.js");

function communityMenu(config, requester, botUser, panelHeader) {
  const select = new StringSelectMenuBuilder()
    .setCustomId("community:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Página Inicial", value: "home" },
      { label: "Verificação", value: "verification" },
      { label: "Whitelist", value: "whitelist" },
      { label: "Registro", value: "register" },
      { label: "Pontuação Staff", value: "staffScore" },
      { label: "Sistema de RPP", value: "rpp" },
      { label: "Sugestão", value: "suggestion" },
      { label: "Migração e Recrutamento", value: "migrationRecruitment" },
      { label: "Sorteio", value: "giveaway" },
      { label: "Verificação (Instagram)", value: "instagramVerification" },
      { label: "Rank's", value: "ranks" }
    );
  return { embeds: [panelHeader(config, requester, botUser)], components: [new ActionRowBuilder().addComponents(select)] };
}

module.exports = { communityMenu };
