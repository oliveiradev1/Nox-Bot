const { ActionRowBuilder, StringSelectMenuBuilder } = require("discord.js");

function communityMenu(config, requester, botUser, panelHeader) {
  const select = new StringSelectMenuBuilder()
    .setCustomId("community:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Verificação", value: "verification" },
      { label: "Whitelist", value: "whitelist" },
      { label: "Registro", value: "register" },
      { label: "Contador de Membros", value: "memberCounter" },
      { label: "Pontuação Staff", value: "staffScore" },
      { label: "Sugestão", value: "suggestion" },
      { label: "Sorteio", value: "giveaway" },
      { label: "Ranks", value: "ranks" },
      { label: "Badge Perfil", value: "profile_badges" }
    );
  return { embeds: [panelHeader(config, requester, botUser)], components: [new ActionRowBuilder().addComponents(select)] };
}

module.exports = { communityMenu };
