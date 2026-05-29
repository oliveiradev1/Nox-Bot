const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } = require("discord.js");
const { normalizeColor } = require("../../utils/discord");

function communityRanksMenu(config) {
  const select = new StringSelectMenuBuilder()
    .setCustomId("community:ranks:open")
    .setPlaceholder("Escolha uma opcao de Rank")
    .addOptions(
      { label: "Rank Chat", value: "ranks_chat" },
      { label: "Rank Call", value: "ranks_call" }
    );
  return {
    embeds: [new EmbedBuilder().setTitle("Central de Configurações - Ancer").setColor(normalizeColor(config.menuColor)).setDescription("Selecione abaixo a área que deseja configurar.")],
    components: [new ActionRowBuilder().addComponents(select), new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary))]
  };
}

function communityRanksSettingsMenu(config, ranks) {
  const s = ranks.settings || {};
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:settings:toggle").setLabel(s.enabled ? "Desativar" : "Ativar").setStyle(s.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:settings:roles").setLabel("Gerenciar Cargos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:settings:categories").setLabel("Gerenciar Categorias").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:settings:hours").setLabel("Horarios").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:settings:muted").setLabel("Tempo Mutado").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:settings:list").setLabel("Listar Configs").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:settings:resetGlobal").setLabel("Resetar Tempo Global").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:ranks:settings:reset").setLabel("Resetar Configs").setStyle(ButtonStyle.Danger)
  );
  const embed = new EmbedBuilder()
    .setTitle("Central de Configurações - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: ${s.enabled ? "(Ativado)" : "(Desativado)"}`,
      `Cargos: \`${(s.roleTimes || []).length} cargo(s)\``,
      `Categorias: \`${(s.categories || []).length} categoria(s)\``,
      `Último Reset: ${s.lastGlobalResetAt ? `<t:${Math.floor(Number(s.lastGlobalResetAt) / 1000)}:R>` : "`Não foi resetado até o momento.`"}`,
      `Contar tempo Mutado: \`${s.mutedTimeCounts ? "Sim" : "Não"}\``,
      `Horário de tempo em dobro: \`${s.doubleTime || "N/A"}\``,
      "",
      "**Observações**",
      "Você precisa definir os cargos e as categorias que o bot irá",
      "contar o tempo em call dos membros!"
    ].join("\n"));
  return { embeds: [embed], components: [row1, row2] };
}

function communityRanksCallMenu(config, ranks) {
  const call = ranks.call || {};
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:call:toggle").setLabel(call.enabled ? "Desativar" : "Ativar").setStyle(call.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:call:channels").setLabel("Configurar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:resetTime").setLabel("Tempo Reset").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:roles").setLabel("Configurar Cargos").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:call:top1").setLabel("Cargo Top1").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:categories").setLabel("Categorias").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:hours").setLabel("Horario Dobro").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:list").setLabel("Listar Configs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:call:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger)
  );
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:call:muted").setLabel("Tempo Mutado").setStyle(ButtonStyle.Secondary)
  );
  const embed = new EmbedBuilder()
    .setTitle("Rank Call - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: ${call.enabled ? "(Ativado)" : "(Desativado)"}`,
      `Reset Global: \`a cada ${Number(call.resetDays) || 60} dias\``,
      `Tempo por Cargo: \`${(ranks.settings?.roleTimes || []).length ? "Configurado" : "Não definido."}\``,
      `Cargo Top1: ${call.topRoleId ? `<@&${call.topRoleId}>` : "`Não definido.`"}`,
      "",
      "**Canais**",
      `Canal de Logs: ${call.logChannelId ? `<#${call.logChannelId}>` : "`Não foi definido.`"}`,
      `Canal de Rank: ${call.rankChannelId ? `<#${call.rankChannelId}>` : "`Não foi definido.`"}`,
      "",
      "**Observações**",
      "Aqui você pode configurar quais cargos por X tempo em call o",
      "usuário ganhará. Também pode configurar apenas 1 cargo para o",
      "top1, deixando o ranking disputado!"
    ].join("\n"));
  return { embeds: [embed], components: [row1, row2, row3] };
}

function communityRanksChatMenu(config, ranks) {
  const chat = ranks.chat || {};
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:chat:toggle").setLabel(chat.enabled ? "Desativar" : "Ativar").setStyle(chat.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:chat:channels").setLabel("Configurar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:messages").setLabel("Configurar Mensagens").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:levels").setLabel("Configurar Level").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:chat:log").setLabel("Canal de Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:list").setLabel("Listar Configurações").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:send").setLabel("Enviar Rank").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:chat:reset").setLabel("Resetar Configs").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("community:ranks:chat:resetAll").setLabel("Resetar Ranking Geral").setStyle(ButtonStyle.Danger)
  );
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:chat:deleteLevelRole").setLabel("Deletar Cargo/Level").setStyle(ButtonStyle.Danger)
  );
  const embed = new EmbedBuilder()
    .setTitle("Central de Ranking - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Rank Status: ${chat.enabled ? "Ativado" : "Desativado"}`,
      `Canais de Contagem: \`${chat.channelIds?.length ? "Configurado" : "Não configurado"}\``,
      `Canal de Logs: ${chat.logChannelId ? `<#${chat.logChannelId}>` : "`Não definido.`"}`,
      `Cargos por Level: \`${(chat.levelRoles || []).length ? "Configurado" : "Não configurado"}\``,
      `Mensagens por Level: \`Padrão (${Number(chat.messagesPerLevel) || 100} mensagens/level)\``,
      "",
      "**Observações**",
      "O botão Configurar Mensagens define a quantidade de",
      "mensagens necessárias para subir de nível!",
      "",
      `Comando de Rank: \`${config.prefix || "x"}rank\``
    ].join("\n"));
  return { embeds: [embed], components: [row1, row2, row3] };
}

function communityRanksLevelUpMenu(config, ranks) {
  const l = ranks.levelUp || {};
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:levelup:toggle").setLabel(l.enabled ? "Desativar" : "Ativar").setStyle(l.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:ranks:levelup:channel").setLabel("Setar Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:levelup:message").setLabel("Setar Mensagem").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:levelup:time").setLabel("Setar Tempo").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("community:ranks:levelup:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger));
  const embed = new EmbedBuilder()
    .setTitle("Ancer - Área de Ranking")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "Olá, {member}",
      "Bem-vindo(a) ao sistema de Ranking!",
      "Segue as etapas logo abaixo:",
      "",
      "- {member} - Marca o usuário;",
      "- {username} - Exibe o nome do usuário;",
      "- {level} - Exibe o level que o membro conseguiu;",
      "",
      "**Informações:**",
      `Status: ${l.enabled ? "Ativado" : "Desativado"}`,
      `Canais: ${l.channelId ? `<#${l.channelId}>` : "`Não definido.`"}`,
      `Tempo de exclusão: \`${Number(l.deleteAfterSeconds) || 0}\``,
      "Mensagem:",
      `\`${l.message || "Eii {member}, você subiu para o level {level}!"}\``,
      "",
      "**Observações**",
      "Se o tempo de exclusão for 0, a mensagem não será excluída!"
    ].join("\n"));
  return { embeds: [embed], components: [row, row2] };
}

function communityRanksUserPanelMenu(config, ranks) {
  const u = ranks.userPanel || {};
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:ranks:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:ranks:user:add").setLabel("Adicionar Level").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:user:remove").setLabel("Remover Level").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:user:set").setLabel("Setar Level").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:ranks:user:blacklist").setLabel("Blacklist").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("community:ranks:user:log").setLabel("Canal de Logs").setStyle(ButtonStyle.Secondary));
  const embed = new EmbedBuilder()
    .setTitle("Central de Ranking - Ancer")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Canal de Logs: ${u.logChannelId ? `<#${u.logChannelId}>` : "`Não definido.`"}`,
      `Usuários Bloqueados: ${(u.blockedUserIds || []).length ? (u.blockedUserIds || []).map(id => `<@${id}>`).join(", ") : "`Nenhum`"}`,
      "",
      "**Observações**",
      "O botão Adicionar Level adiciona level ao usuário; Remover",
      "Level faz o contrário. O botão Setar Level define um level para o",
      "usuário. O botão Blacklist bloqueia um usuário de receber XP!"
    ].join("\n"));
  return { embeds: [embed], components: [row, row2] };
}

module.exports = {
  communityRanksMenu,
  communityRanksChatMenu,
  communityRanksCallMenu,
  communityRanksSettingsMenu,
  communityRanksUserPanelMenu,
  communityRanksLevelUpMenu
};
