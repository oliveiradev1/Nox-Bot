const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityGiveawayMenu(config, g) {
  const readyForEmbed = Boolean(g.channelId && Number(g.durationSeconds) > 0 && Number(g.winners) > 0);
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:giveaway:fake").setLabel("Sorteio Fake").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:duration").setLabel("Duração").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:winners").setLabel("Ganhadores").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:channel").setLabel("Canal").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:giveaway:requirements").setLabel("Requisitos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:embed").setLabel("Configurar Embed").setStyle(ButtonStyle.Secondary).setDisabled(!readyForEmbed),
    new ButtonBuilder().setCustomId("community:giveaway:reset").setLabel("Resetar Sorteio").setStyle(ButtonStyle.Danger)
  );
  const embed = new EmbedBuilder()
    .setTitle("Central de Configurações - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Sorteio Fake: \`${g.fakeWinnerId ? "Ativado" : "Desativado"}\``,
      `Duração: \`${Number(g.durationSeconds) || 0} segundos\``,
      `Ganhadores: \`${Number(g.winners) || 0} ganhadores\``,
      `Canal: ${g.channelId ? `<#${g.channelId}>` : "`Não foi definido`"}`,
      "",
      "**Requisitos**",
      `Estar em Call: \`${g.requiresVoice ? "Ativado" : "Desativado"}\``,
      `Mensagens: \`${g.requiresMessages ? "Ativado" : "Desativado"}\``
    ].join("\n"));
  return { embeds: [embed], components: [row1, row2] };
}

function communityGiveawayRequirementsMenu(config, g) {
  const embed = new EmbedBuilder()
    .setTitle("Requisitos do Sorteio - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "Selecione o requisito que deseja configurar.",
      "",
      `Requisito de Call\n\`${g.requiresVoice ? "Ativado" : "Desativado"}\``,
      `Requisito de Mensagens\n\`${g.requiresMessages ? "Ativado" : "Desativado"}\``
    ].join("\n"));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:giveaway:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:giveaway:req:call").setLabel("Requisito de Call").setStyle(g.requiresVoice ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:giveaway:req:messages").setLabel("Requisito de Mensagens").setStyle(g.requiresMessages ? ButtonStyle.Success : ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row] };
}

function communityGiveawayEmbedMenu(config, g) {
  const e = g.embed || {};
  const embed = new EmbedBuilder()
    .setTitle(e.title || "Título")
    .setColor(normalizeColor(e.color || config.menuColor))
    .setDescription(e.description || "Todos os campos os quais estiverem vazios não iráo aparecer ao enviar a mensagem.\n\n**Sobre:**\nGanhadores: " + (Number(g.winners) || 1) + "\nParticipantes: 0\nTermina: em um minuto");
  if (e.image) embed.setImage(e.image);
  if (e.thumbnail) embed.setThumbnail(e.thumbnail);
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:giveaway:embed:title").setLabel("Definir Título").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:giveaway:embed:description").setLabel("Definir Descrição").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:giveaway:embed:image").setLabel("Definir Imagem").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:giveaway:embed:thumbnail").setLabel("Definir Imagem de Canto").setStyle(ButtonStyle.Primary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:giveaway:embed:color").setLabel("Definir Cor").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:giveaway:embed:send").setLabel("Enviar").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:giveaway:back").setLabel("Voltar").setStyle(ButtonStyle.Success)
  );
  return { embeds: [embed], components: [row1, row2] };
}

module.exports = { communityGiveawayMenu, communityGiveawayRequirementsMenu, communityGiveawayEmbedMenu };
