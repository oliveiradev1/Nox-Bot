const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder
} = require("discord.js");
const fs = require("fs");
const path = require("path");
const { normalizeColor } = require("../utils/discord");
const { communityMenu: buildCommunityMenu, communitySectionMenu: buildCommunitySectionMenu } = require("../systems/community");
const { securityInviteCleanupMenu } = require("../systems/security/inviteCleanupMenu");
const { securityBlockedMessagesMenu } = require("../systems/security/blockedMessagesMenu");

const EMBED_SEPARATOR_LINE = "\u2501".repeat(34);

function mainMenu(config, requester, botUser) {
  const embed = panelHeader(config, requester, botUser);

  return { embeds: [embed], components: [navigationRow("inicio")] };
}

function panelHeader(config, requester = null, botUser = null) {
  const requesterMention = requester?.id ? `<@${requester.id}>` : null;
  const requesterName = requester?.username || requester?.tag || "Usuário";
  const requesterHandle = requester?.tag || requester?.username || "`usuario`";
  const requestedAt = new Date();
  const requestedAtText = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(requestedAt);

  const embed = new EmbedBuilder()
    .setTitle("Central de Configurações")
    .setDescription([
      requester ? "**Administrador(a)**" : "Selecione uma opção abaixo para configurar o bot.",
      requester ? `${requesterMention}` : null,
      requester ? `\`(${requesterHandle})\`` : null,
      "",
      "**Importante:**",
      "[**Suporte**](https://discord.gg/noxtweaks) `|` [**Site**](https://www.noxtweaks.com/)"
    ].filter(line => line !== null && line !== undefined).join("\n"))
    .setColor(normalizeColor(config.menuColor))
    .setThumbnail(botUser?.displayAvatarURL?.({ size: 256 }) || requester?.displayAvatarURL?.({ size: 256 }) || null)
    .setFooter({
      text: `Solicitado por: ${requesterName} ・ ${requestedAtText}`,
      iconURL: requester?.displayAvatarURL?.({ size: 64 }) || null
    });
  return embed;
}

function serverMenu(config, requester = null, botUser = null) {
  const select = new StringSelectMenuBuilder()
    .setCustomId("server:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Página Inicial", value: "home" },
      { label: "Bem-vindo", value: "welcome" },
      { label: "Auto Cargo", value: "autorole" },
      { label: "Auto Reações", value: "autoreactions" },
      { label: "Reações por Usuários", value: "userreactions" },
      { label: "Auto Mensagem", value: "automessage" },
      { label: "Limpeza de mensagens", value: "messagecleanup" }
    );

  return {
    embeds: [panelHeader(config, requester, botUser)],
    components: [
      new ActionRowBuilder().addComponents(select)
    ]
  };
}

function communityMenu(config, requester = null, botUser = null) {
  return buildCommunityMenu(config, requester, botUser, panelHeader);
}

function communitySectionMenu(config, section, requester = null, botUser = null) {
  return buildCommunitySectionMenu(config, section, panelHeader, botUser);
}

function serverSectionMenu(config, section) {
  if (section === "welcome") return welcomeMenu(config);
  if (section === "autorole") return autoRoleMenu(config);
  if (section === "autoreactions") {
    return simpleServerPanel(config, "Painel de Auto Reações", config.autoReactions?.enabled, [
      `Reações Configuradas: **${config.autoReactions?.items?.length || 0}**`
    ], [
      new ButtonBuilder().setCustomId("server:autoreactionsToggle").setLabel(config.autoReactions?.enabled ? "Desativar" : "Ativar").setStyle(config.autoReactions?.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
      new ButtonBuilder().setCustomId("server:autoreactionAdd").setLabel("Adicionar Reação").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("server:autoreactionList").setLabel("Listar Configurações").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("server:autoreactionRemove").setLabel("Remover Reação").setStyle(ButtonStyle.Danger)
    ]);
  }
  if (section === "userreactions") {
    return simpleServerPanel(config, "Reações Personalizadas", config.userReactions?.enabled, [
      `Usuários Configurados: **${Object.keys(config.userReactions?.users || {}).length}**`,
      `Canais Permitidos: **${config.userReactions?.channels?.length || 0}**`
    ], [
      new ButtonBuilder().setCustomId("server:userreactionsToggle").setLabel(config.userReactions?.enabled ? "Desativar" : "Ativar").setStyle(config.userReactions?.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
      new ButtonBuilder().setCustomId("server:userreactionChannels").setLabel("Gerenciar Canais").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("server:userreactionUsers").setLabel("Gerenciar Usuários").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("server:userreactionList").setLabel("Listar Configurações").setStyle(ButtonStyle.Secondary)
    ]);
  }
  if (section === "automessage") {
    return simpleServerPanel(config, "Painel de Auto Mensagem", config.autoMessages?.enabled, [
      `Mensagens Configuradas: **${config.autoMessages?.items?.length || 0}**`,
      "Você pode configurar até 10 canais para mensagens automáticas."
    ], [
      new ButtonBuilder().setCustomId("server:automessageToggle").setLabel(config.autoMessages?.enabled ? "Desativar" : "Ativar").setStyle(config.autoMessages?.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
      new ButtonBuilder().setCustomId("server:automessageAdd").setLabel("Configurar Mensagens").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("server:automessageList").setLabel("Listar Mensagens").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("server:automessageReset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
    ]);
  }
  if (section === "messagecleanup") return messageCleanupMenu(config);
  return serverMenu(config);
}

function messageCleanupMenu(config) {
  const cleanup = config.messageCleanup || {};
  const targets = cleanup.targets || [];
  const embedData = cleanup.warningEmbed || {};
  const embed = new EmbedBuilder()
    .setTitle("Painel - Limpeza de Mensagens")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: **${cleanup.enabled ? "Ativado" : "Desativado"}**`,
      `Canais/Categorias: **${targets.length} configurado(s)**`,
      `Limpeza programada: **Diariamente as ${cleanup.time || "03:00"}**`,
      "",
      "**Embed de aviso**",
      `Título: **${embedData.title || "Limpeza de mensagens"}**`,
      `Mensagem: ${embedData.description ? `\`${String(embedData.description).slice(0, 120)}\`` : "`Não configurada`"}`,
      "",
      "**Observações**",
      "O bot avisa os canais configurados 10 segundos antes da limpeza.",
      "Categorias limpam todos os canais de texto dentro delas.",
      "Mensagens com mais de 14 dias Não serão deletadas."
    ].join("\n"));

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("server:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("server:cleanupToggle").setLabel(cleanup.enabled ? "Desativar" : "Ativar").setStyle(cleanup.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("server:cleanupTargets").setLabel("Configurar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:cleanupTime").setLabel("Configurar Horário").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:cleanupEmbed").setLabel("Configurar Embed").setStyle(ButtonStyle.Primary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("server:cleanupList").setLabel("Listar Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:cleanupReset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [row1, row2] };
}

function welcomeMenu(config) {
  const w = config.welcome || {};
  const embed = new EmbedBuilder()
    .setTitle("Painel de Bem-Vindo")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      "Segue a informação abaixo:",
      "`{member}` - Marca o usuário;",
      "`{username}` - Exibe o nome do usuário;",
      "`{servername}` - Exibe o nome do servidor;",
      "",
      "**Configurações**",
      `Mensagem ao Entrar: **${w.enabled ? "Ativado" : "Desativado"}**`,
      `Mensagem após Registro: **${w.afterRegister ? "Ativado" : "Desativado"}**`,
      `Mensagem na DM: **${w.dmEnabled ? "Ativado" : "Desativado"}**`,
      `Canal: ${w.channelId ? `<#${w.channelId}>` : "`Não configurado`"}`,
      `Tempo de exclusão: **${w.deleteAfter || 30} segundos**`,
      `Modo: **${w.mode || "Normal"}**`,
      `Mensagem: **${w.message ? "Configurado" : "Não configurado"}**`,
      `Imagem: ${w.image ? `[configurada](${w.image})` : "`Não configurado`"}`
    ].join("\n"));

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("server:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("server:welcomeToggle").setLabel(w.enabled ? "Desabilitar" : "Habilitar").setStyle(w.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("server:welcomeChannel").setLabel("Configurar Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:welcomeMode").setLabel("Modo Embed").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:welcomeTime").setLabel("Configurar Tempo").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("server:welcomeMessage").setLabel("Configurar Mensagem").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:welcomeDm").setLabel("Configurar Embed DM").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:welcomePreview").setLabel("Preview").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:welcomeResetMessage").setLabel("Resetar Mensagem").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("server:welcomeResetChannel").setLabel("Resetar Canal").setStyle(ButtonStyle.Danger)
  );
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("server:welcomeImage").setLabel("Imagem").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:welcomeClearImage").setLabel("Remover Imagem").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [row1, row2, row3] };
}

function autoRoleMenu(config) {
  const a = config.autoRole;
  const embed = new EmbedBuilder()
    .setTitle("Painel de Auto Cargos")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: **${a.enabled ? "Ativado" : "Desativado"}**`,
      `Cargo Membros: ${a.roleId ? `<@&${a.roleId}>` : "`Não configurado`"}`,
      `Cargo Bots: ${a.botRoleId ? `<@&${a.botRoleId}>` : "`Não configurado`"}`,
      `Cargo Boosters: ${a.boosterRoleId ? `<@&${a.boosterRoleId}>` : "`Não configurado`"}`,
      "",
      "**Observações**",
      "Cargo de membros será dado apenas para pessoas ao entrar no servidor.",
      "Cargo de bots será dado apenas para bots ao entrar no servidor.",
      "Cargo de booster será dado quando alguém impulsionar seu servidor."
    ].join("\n"));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("server:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("server:autoroleToggle").setLabel(a.enabled ? "Desativar" : "Ativar").setStyle(a.enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("server:autorole").setLabel("Definir Cargo Membro").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:autoroleBot").setLabel("Definir Cargo Bot").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("server:autoroleBooster").setLabel("Definir Cargo Booster").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row] };
}

function simpleServerPanel(config, title, enabled, lines, buttons) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Informações**",
      `Status: **${enabled ? "Ativado" : "Desativado"}**`,
      ...lines
    ].join("\n"));
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("server:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
        ...buttons.slice(0, 4)
      )
    ]
  };
}

function securityMenu(config, requester = null, botUser = null) {
  const select = new StringSelectMenuBuilder()
    .setCustomId("security:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Sistema inteiro", value: "enabled" },
      { label: "Anti links", value: "antiLinks" },
      { label: "Anti everyone/here", value: "antiEveryone" },
      { label: "Anti spam", value: "antiSpam" },
      { label: "Anti bot join", value: "antiBotJoin" },
      { label: "Anti deletar canais", value: "antiChannelDelete" },
      { label: "Anti deletar cargos", value: "antiRoleDelete" },
      { label: "Anti criar canais", value: "antiChannelCreate" },
      { label: "Anti criar cargos", value: "antiRoleCreate" },
      { label: "Anti webhook", value: "antiWebhookCreate" },
      { label: "Anti criação em massa", value: "antiMassCreateEnabled" },
      { label: "Anti ban", value: "antiBan" },
      { label: "Bloquear Mensagens", value: "blockedMessages" },
      { label: "Limpeza de convites", value: "inviteCleanup" },
      { label: "Backup/Restore Automático", value: "backupRestoreAuto" }
    );

  return { embeds: [panelHeader(config, requester, botUser)], components: [new ActionRowBuilder().addComponents(select)] };
}

function securityOptionMenu(config, key, botUser = null) {
  if (key === "blockedMessages") return securityBlockedMessagesMenu(config, botUser);
  if (key === "inviteCleanup") return securityInviteCleanupMenu(config, botUser);
  if (key === "backupRestoreAuto") return securityBackupRestoreAutoMenu(config, botUser);
  const labels = {
    enabled: "Sistema de Segurança",
    antiLinks: "Anti Links",
    antiEveryone: "Anti Everyone/Here",
    antiSpam: "Anti Spam",
    antiBotJoin: "Anti Bot Join",
    antiChannelDelete: "Anti Deletar Canais",
    antiRoleDelete: "Anti Deletar Cargos",
    antiChannelCreate: "Anti Criar Canais",
    antiRoleCreate: "Anti Criar Cargos",
    antiWebhookCreate: "Anti Webhook",
    antiMassCreateEnabled: "Anti Criação em Massa",
    antiBan: "Anti Ban",
    blockedMessages: "Bloquear Mensagens",
    inviteCleanup: "Limpeza de Convites"
  };
  const themes = {
    enabled: {
      emoji: "🛡️",
      note: "Controla o estado geral do sistema de segurança do bot."
    },
    antiLinks: {
      emoji: "🔗",
      note: "Bloqueia links suspeitos e ajuda a reduzir divulgação indevida."
    },
    antiEveryone: {
      emoji: "📣",
      note: "Evita abuso com menções em massa usando @everyone e @here."
    },
    antiSpam: {
      emoji: "🚫",
      note: "Detecta spam em janela curta de mensagens e aplica a ação definida."
    },
    antiBotJoin: {
      emoji: "🤖",
      note: "Impede entrada de bots não autorizados quando ativado."
    },
    antiChannelDelete: {
      emoji: "🧱",
      note: "Protege o servidor contra deleção indevida de canais."
    },
    antiRoleDelete: {
      emoji: "🏷️",
      note: "Protege contra exclusão maliciosa de cargos."
    },
    antiChannelCreate: {
      emoji: "📁",
      note: "Bloqueia criação indevida de canais em massa."
    },
    antiRoleCreate: {
      emoji: "🛠️",
      note: "Bloqueia criação indevida de cargos em massa."
    },
    antiWebhookCreate: {
      emoji: "🛠️",
      note: "Evita criação de webhooks usados para spam e invasão."
    },
    antiMassCreateEnabled: {
      emoji: "⚠️",
      note: "Limita criação em massa de cargos/canais em curto período."
    },
    antiBan: {
      emoji: "⛔",
      note: "Impede bans indevidos feitos por contas comprometidas."
    },
    blockedMessages: {
      emoji: "🚫",
      note: "Bloqueia palavras proibidas em canais configurados, com exceções por cargo e canal."
    },
    inviteCleanup: {
      emoji: "🧹",
      note: "Remove convites antigos ou criados por membros sem cargos permitidos."
    }
  };
  const theme = themes[key] || { emoji: "🛡️", note: "Proteção de segurança do servidor." };
  const active = key === "antiMassCreateEnabled"
    ? Boolean(config.security?.antiMassCreate?.enabled)
    : key === "blockedMessages"
      ? Boolean(config.security?.blockMessages?.enabled)
    : Boolean(config.security[key]);
  const statusText = active ? "(Ativado)" : "(Desativado)";
  const statusIcon = active ? "🟢" : "🔴";
  const logsChannel = config.logs?.security ? `<#${config.logs.security}>` : "`não configurado`";

  const antiBanConfig = config.security?.antiBanConfig || {};
  const protectedRoles = antiBanConfig.protectedRoleIds || [];
  const allowedExecutorRoles = antiBanConfig.allowedExecutorRoleIds || [];
  const embed = new EmbedBuilder()
    .setTitle(`${theme.emoji} Painel de ${labels[key] || key}`)
    .setColor(active ? 0x28a745 : 0xff4d4f)
    .setDescription([
      "**Informações**",
      `Status: ${statusIcon} \`${statusText}\``,
      `Canal de Logs: ${logsChannel}`,
      "",
      "**Observações**",
      theme.note,
      "",
      "**Detalhes Técnicos**",
      `Ação: **${config.security.action || "timeout"}**`,
      `Modo observar: **${config.security.observeOnly ? "Sim" : "Não"}**`,
      `Spam: **${config.security.spamLimit || 4} msg / ${config.security.spamWindowSeconds || 2}s**`,
      key === "antiBan" ? `Cargos com AntBan: ${protectedRoles.length ? `\`${protectedRoles.length}\`` : "`Não Definido`"}` : null,
    key === "antiBan" ? `Cargos Permitidos: ${allowedExecutorRoles.length ? `\`${allowedExecutorRoles.length}\`` : "`Não Definido`"}` : null,
      key === "blockedMessages" ? `Palavras bloqueadas: **${(config.security?.blockMessages?.words || []).length}**` : null,
      key === "blockedMessages" ? `Canais de exceção: **${(config.security?.blockMessages?.allowedChannelIds || []).length}**` : null,
      key === "blockedMessages" ? `Cargos de exceção: **${(config.security?.blockMessages?.allowedRoleIds || []).length}**` : null,
      key === "blockedMessages" ? `Ação: **${config.security?.blockMessages?.action || "delete"}**` : null,
      key === "enabled" ? `Confiáveis: **${(config.security?.trustedUserIds || []).length} usuários / ${(config.security?.trustedBotIds || []).length} bots**` : null,
      key === "enabled" ? `Quarentena bot: **${config.security?.botQuarantine?.enabled ? "on" : "off"}**` : null,
      key === "enabled" ? `Anti-massa: **${config.security?.antiMassCreate?.enabled ? "on" : "off"}**` : null,
      key === "enabled" ? `Rate comando: **${config.security?.commandRateLimit?.enabled ? "on" : "off"}**` : null,
      key === "enabled" ? `DM segurança: dono **${config.security?.incidentAlerts?.dmOwner ? "on" : "off"}** + **${(config.security?.incidentAlerts?.userIds || []).length}** IDs` : null,
      key === "enabled" ? `Backup: **${config.security?.configBackups?.enabled ? "on" : "off"}** em ${config.security?.configBackups?.channelId ? `<#${config.security.configBackups.channelId}>` : "`sem canal`"}` : null,
      key === "enabled" ? `Emergência: **${config.security?.emergencyMode?.enabled ? "on" : "off"}**` : null,
      "",
      "Use os botões abaixo para ajustar este módulo."
    ].filter(Boolean).join("\n"));
  embed.setThumbnail(config.ticket?.thumbnailImage || botUser?.displayAvatarURL?.({ size: 256 }) || null);

  if (key === "antiBan") {
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("security:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`security:set:${key}:${active ? "off" : "on"}`).setLabel(active ? "Desativar" : "Ativar").setStyle(active ? ButtonStyle.Danger : ButtonStyle.Success),
      new ButtonBuilder().setCustomId("security:antiban:setProtectedRoles").setLabel("Adicionar Cargo (Ant Ban)").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:antiban:setAllowedRoles").setLabel("Adicionar Cargo (Permitidos)").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`security:setLogChannel:${key}`).setLabel("Adicionar Logs").setStyle(ButtonStyle.Secondary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("security:antiban:list").setLabel("Listar Configurações").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:antiban:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
    );
    return { embeds: [embed], components: [row1, row2] };
  }

  if (key === "blockedMessages") {
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("security:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`security:set:${key}:${active ? "off" : "on"}`).setLabel(active ? "Desativar" : "Ativar").setStyle(active ? ButtonStyle.Danger : ButtonStyle.Success),
      new ButtonBuilder().setCustomId("security:blockedMessages:addWords").setLabel(`+ Palavra (${(config.security?.blockMessages?.words || []).length})`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:blockedMessages:removeWords").setLabel(`- Palavra (${(config.security?.blockMessages?.words || []).length})`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:blockedMessages:action").setLabel(`Ação: ${config.security?.blockMessages?.action === "ban" ? "banir" : config.security?.blockMessages?.action === "kick" ? "kikar" : "apagar"}`).setStyle(ButtonStyle.Secondary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("security:blockedMessages:addChannels").setLabel(`+ Canal (${(config.security?.blockMessages?.allowedChannelIds || []).length})`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:blockedMessages:removeChannels").setLabel(`- Canal (${(config.security?.blockMessages?.allowedChannelIds || []).length})`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:blockedMessages:addRoles").setLabel(`+ Cargo (${(config.security?.blockMessages?.allowedRoleIds || []).length})`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:blockedMessages:removeRoles").setLabel(`- Cargo (${(config.security?.blockMessages?.allowedRoleIds || []).length})`).setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:blockedMessages:list").setLabel("Listar").setStyle(ButtonStyle.Primary)
    );
    const row3 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("security:blockedMessages:logs").setLabel("Canal de Logs").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("security:blockedMessages:reset").setLabel("Resetar Tudo").setStyle(ButtonStyle.Danger)
    );
    return { embeds: [embed], components: [row1, row2, row3] };
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`security:set:${key}:${active ? "off" : "on"}`).setLabel(active ? "Desativar" : "Ativar").setStyle(active ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`security:setLogChannel:${key}`).setLabel("Definir Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:settings").setLabel("Punições/Limites").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:advanced").setLabel("Avançado").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row] };
}

function securityBackupRestoreAutoMenu(config, botUser = null) {
  const backup = config.security?.configBackups || {};
  const enabled = backup.enabled !== false;
  const lastTs = backup.lastBackupAt ? Math.floor(Number(backup.lastBackupAt) / 1000) : null;
  const intervalMinutes = Math.max(30, Number(backup.intervalMinutes) || 360);
  const hours = Math.max(1, Math.floor(intervalMinutes / 60));
  const found = lastTs ? true : hasAnyBackupFile();
  const allowedRoles = backup.allowedRoleIds || [];

  const embed = new EmbedBuilder()
    .setTitle("Backup/Restore")
    .setColor(enabled ? 0x22c55e : 0xef4444)
    .setDescription([
      "**Informações**",
      `Status: ${enabled ? "🟢 `(Ativado)`" : "🔴 `(Desativado)`"}`,
      `Backup: ${found ? "`Backup encontrado`" : "`Nenhum backup encontrado`"}`,
      `Canal de Logs: ${backup.channelId ? `<#${backup.channelId}>` : "`Não foi definido.`"}`,
      `Backup a cada: \`${hours} hora(s)\``,
      `Cargos Permitidos: \`${allowedRoles.length} cargo(s)\``,
      `Último Backup: ${lastTs ? `<t:${lastTs}:F>` : "`Nunca`"}`,
      "",
      "**Observações**",
      "O sistema fará backups automáticos do servidor no intervalo configurado e poderá restaurar canais/cargos excluídos por usuários não autorizados."
    ].join("\n"));
  embed.setThumbnail(config.ticket?.thumbnailImage || botUser?.displayAvatarURL?.({ size: 256 }) || null);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`security:backup:toggle:${enabled ? "off" : "on"}`).setLabel(enabled ? "Desativar" : "Ativar").setStyle(enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("security:backup:setRoles").setLabel("Definir Cargos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:backup:setInterval").setLabel("Definir Intervalo").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("security:backup:setLogs").setLabel("Definir Logs").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("security:backup:reset").setLabel("Resetar Configurações").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [row1, row2] };
}

function hasAnyBackupFile() {
  try {
    const backupDir = path.join(__dirname, "..", "..", "data", "backups");
    if (!fs.existsSync(backupDir)) return false;
    return fs.readdirSync(backupDir).some(name => name.endsWith(".json"));
  } catch {
    return false;
  }
}

function logMenu(config, requester = null, botUser = null) {
  const channel = key => config.logs[key] ? `<#${config.logs[key]}>` : "`N/A`";
  const embed = panelHeader(config, requester, botUser)
    .setDescription([
      requester ? `Solicitado por: ${requester}` : null,
      requester ? "" : null,
      "**Banimentos e expulsoes**",
      `Banimentos -> ${channel("ban")}`,
      `Desbanimentos -> ${channel("unban")}`,
      `Expulsoes -> ${channel("kick")}`,
      "",
      "**Cargos**",
      `Criar cargos -> ${channel("roleCreate")}`,
      `Deletar cargos -> ${channel("roleDelete")}`,
      `Editar cargos -> ${channel("roleUpdate")}`,
      `Adicionar cargos -> ${channel("roleAdd")}`,
      `Remover cargos -> ${channel("roleRemove")}`,
      "",
      "**Canais**",
      `Criar canais -> ${channel("channelCreate")}`,
      `Deletar canais -> ${channel("channelDelete")}`,
      `Atualizar canais -> ${channel("channelUpdate")}`,
      "",
      "**Membros silenciados**",
      `Silenciados chat -> ${channel("muteText")}`,
      `Silenciados voz -> ${channel("muteVoice")}`,
      "",
      "**Bots adicionados**",
      `Bots adicionados -> ${channel("antiBot")}`,
      "",
      "**Entrada e Saída**",
      `Entrada de membros -> ${channel("memberJoin")}`,
      `Saída de membros -> ${channel("memberLeave")}`,
      "",
      "**Mensagens**",
      `Mensagens apagadas -> ${channel("messageDelete")}`,
      `Mensagens atualizadas -> ${channel("messageUpdate")}`,
      "",
      "**Boosters**",
      `Impulsos do servidor -> ${channel("booster")}`,
      "",
      "**Tráfego de voz**",
      `Tráfego de voz -> ${channel("voiceTraffic")}`
    ].filter(Boolean).join("\n"));

  const select = new StringSelectMenuBuilder()
    .setCustomId("log:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Banimentos", value: "ban" },
      { label: "Cargos", value: "roleCreate" },
      { label: "Canais", value: "channelCreate" },
      { label: "Mensagens", value: "messageDelete" },
      { label: "Tráfego de voz", value: "voiceTraffic" },
      { label: "Bots Adicionados", value: "antiBot" },
      { label: "Entrada de Membros", value: "memberJoin" },
      { label: "Saída de Membros", value: "memberLeave" },
      { label: "Membros Silenciados", value: "muteText" },
      { label: "Boosters", value: "booster" }
    );

  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("log:setAll").setLabel("Tudo em um canal").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("log:disableAll").setLabel("Desativar todos").setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select), actions] };
}

function feedbackMenu(config, requester = null, botUser = null) {
  const feedback = config.feedback || {};
  const embed = panelHeader(config, requester, botUser)
    .setTitle("Sistema de Feedback")
    .setDescription([
      requester ? `Solicitado por: ${requester}` : null,
      "**Configurações**",
      `Status: **${feedback.enabled !== false ? "Ativado" : "Desativado"}**`,
      `Canal de feedback: ${feedback.channelId ? `<#${feedback.channelId}>` : "`Não configurado`"}`,
      "",
      "**Mensagem DM**",
      feedback.message ? `\`\`\`${String(feedback.message).slice(0, 900)}\`\`\`` : "`padrão`",
      "**Mensagem se DM estiver fechada**",
      feedback.fallbackMessage ? `\`\`\`${String(feedback.fallbackMessage).slice(0, 900)}\`\`\`` : "`padrão`"
    ].filter(Boolean).join("\n"));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("feedback:toggle").setLabel(feedback.enabled !== false ? "Desativar" : "Ativar").setStyle(feedback.enabled !== false ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("feedback:setChannel").setLabel("Canal Feedback").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("feedback:setMessage").setLabel("Mensagem DM").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("feedback:setFallback").setLabel("Mensagem Ticket").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("menu:back").setLabel("Voltar").setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row] };
}

function reportsMenu(config, requester = null, botUser = null) {
  const reports = config.reports || {};
  const embed = panelHeader(config, requester, botUser)
    .setTitle("Relatórios Automáticos")
    .setDescription([
      requester ? `Solicitado por: ${requester}` : null,
      "**Configurações**",
      `Status: **${reports.enabled !== false ? "Ativado" : "Desativado"}**`,
      `Canal de relatórios: ${reports.channelId ? `<#${reports.channelId}>` : "`Não configurado`"}`,
      "",
      "Quando um ticket for fechado, o bot envia um resumo com dono, responsável, horários, motivo, quantidade de mensagens e arquivo `.txt` com os detalhes."
    ].filter(Boolean).join("\n"));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("reports:toggle").setLabel(reports.enabled !== false ? "Desativar" : "Ativar").setStyle(reports.enabled !== false ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("reports:setChannel").setLabel("Canal Relatórios").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("menu:back").setLabel("Voltar").setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row] };
}

function oldSalesMenu(config, requester = null, botUser = null) {
  const sales = config.sales || {};
  const products = Object.keys(sales.products || {});
  const embed = panelHeader(config, requester, botUser)
    .setTitle("Configurações - Vendas")
    .setDescription([
      requester ? `Solicitado por: ${requester}` : null,
      "**Loja**",
      `Produtos cadastrados: **${products.length}**`,
      `Pix ativo: **${sales.pix?.mode === "mercadopago" ? "Mercado Pago" : "Manual"}**`,
      `Cargos responsáveis: ${formatRoleIds(sales.managerRoleIds)}`,
      "",
      "Selecione uma opção abaixo para configurar a loja."
    ].filter(Boolean).join("\n"));

  const select = new StringSelectMenuBuilder()
    .setCustomId("sales:open")
    .setPlaceholder("Vendas")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Pix", value: "pix" },
      { label: "Cadastrar Produto", value: "createProduct" },
      { label: "Gerenciar Produto", value: "manageProduct" }
    );

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] };
}

function salesMenu(config, requester = null, botUser = null) {
  const sales = config.sales || {};
  const products = Object.keys(sales.products || {});
  const salesTickets = Object.keys(sales.ticketPanels || {});
  const embed = panelHeader(config, requester, botUser)
    .setTitle("Configurações - Vendas")
    .setDescription([
      requester ? `Solicitado por: ${requester}` : null,
      "**Loja**",
      `Produtos cadastrados: **${products.length}**`,
      `Tickets de venda criados: **${salesTickets.length}**`,
      `Pix ativo: **${sales.pix?.mode === "mercadopago" ? "Mercado Pago" : "Manual"}**`,
      `Cargos responsáveis: ${formatRoleIds(sales.managerRoleIds)}`,
      `Feedback vendas: ${sales.feedback?.channelId ? `<#${sales.feedback.channelId}>` : "`não configurado`"}`,
      `Relatório vendas: ${sales.reports?.channelId ? `<#${sales.reports.channelId}>` : "`não configurado`"}`,
      "",
      "Selecione uma opção abaixo para configurar a loja."
    ].filter(Boolean).join("\n"));

  const select = new StringSelectMenuBuilder()
    .setCustomId("sales:open")
    .setPlaceholder("Vendas")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Pix", value: "pix" },
      { label: "Cadastrar Produto", value: "createProduct" },
      { label: "Gerenciar Produto", value: "manageProduct" },
      { label: "Abrir Ticket", value: "ticketCreate" },
      { label: "Gerenciar Ticket", value: "ticketManage" },
      { label: "Feedback Venda", value: "salesFeedback" },
      { label: "Relatório de Venda", value: "salesReports" }
    );

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] };
}

function salesTicketConfigView(config) {
  return {
    ...config,
    ticket: config.sales?.ticket || {},
    ticketPanels: config.sales?.ticketPanels || {},
    tickets: config.sales?.tickets || {}
  };
}

function replaceCustomIdPrefix(payload, from, to) {
  return JSON.parse(JSON.stringify(payload).replaceAll(`"${from}:`, `"${to}:`));
}

function salesTicketPayload(payload) {
  return {
    ...payload,
    components: replaceCustomIdPrefix({ components: payload.components || [] }, "ticket", "salesTicket").components || []
  };
}

function salesTicketMenu(config, requester = null, botUser = null) {
  const payload = salesTicketPayload(ticketMenu(salesTicketConfigView(config), requester, botUser));
  payload.embeds[0].setTitle("Tickets de Venda");
  return payload;
}

function salesTicketManageListMenu(config) {
  const payload = salesTicketPayload(ticketManageListMenu(salesTicketConfigView(config)));
  payload.embeds[0].setTitle("Gerenciar Tickets de Venda");
  return payload;
}

function salesTicketManageMenu(config, panelId) {
  const payload = salesTicketPayload(ticketManageMenu(salesTicketConfigView(config), panelId));
  const view = salesTicketConfigView(config);
  const selectedId = panelId && view.ticketPanels?.[panelId] ? panelId : view.ticket?.selectedPanelId;
  const panel = selectedId ? view.ticketPanels?.[selectedId] : null;
  payload.embeds[0].setTitle("Gerenciando um ticket de venda!");
  if (panel) {
    const currentDescription = payload.embeds[0].data?.description || "";
    payload.embeds[0].setDescription(`${currentDescription}\nCargo de pagamento: ${panel.paymentRoleId ? `<@&${panel.paymentRoleId}>` : "`N/A`"}`);
  }
  payload.components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("salesTicket:paymentRole").setLabel("Cargo de Pgt").setStyle(ButtonStyle.Secondary)
    )
  );
  return payload;
}

function salesTicketAutomaticMessageMenu(config, panelId) {
  return salesTicketPayload(ticketAutomaticMessageMenu(salesTicketConfigView(config), panelId));
}

function salesTicketImageMenu(config, panelId) {
  return salesTicketPayload(ticketImageMenu(salesTicketConfigView(config), panelId));
}

function salesTicketOpenListMenu(config, panelId) {
  const payload = salesTicketPayload(ticketOpenListMenu(salesTicketConfigView(config), panelId));
  payload.embeds[0].setTitle("Tickets de Venda Abertos");
  return payload;
}

function salesTicketButtonMenu(config, panelId) {
  return salesTicketPayload(ticketButtonMenu(salesTicketConfigView(config), panelId));
}

function salesTicketEmbedOverviewMenu(config, panelId) {
  return salesTicketPayload(ticketEmbedOverviewMenu(salesTicketConfigView(config), panelId));
}

function salesTicketEmbedConfigMenu(config, kind) {
  return salesTicketPayload(ticketEmbedConfigMenu(salesTicketConfigView(config), kind));
}

function salesTicketSelectMenuPanel(config, panelId) {
  return salesTicketPayload(ticketSelectMenuPanel(salesTicketConfigView(config), panelId));
}

function salesTicketSelectOptionMenu(config, optionId) {
  return salesTicketPayload(ticketSelectOptionMenu(salesTicketConfigView(config), optionId));
}

function salesFeedbackMenu(config, requester = null, botUser = null) {
  const payload = feedbackMenu({ ...config, feedback: config.sales?.feedback || {} }, requester, botUser);
  payload.embeds[0].setTitle("Feedback - Vendas");
  return {
    ...payload,
    components: replaceCustomIdPrefix({ components: payload.components || [] }, "feedback", "salesFeedback").components || []
  };
}

function salesReportsMenu(config, requester = null, botUser = null) {
  const payload = reportsMenu({ ...config, reports: config.sales?.reports || {} }, requester, botUser);
  payload.embeds[0].setTitle("Relatórios - Vendas");
  return {
    ...payload,
    components: replaceCustomIdPrefix({ components: payload.components || [] }, "reports", "salesReports").components || []
  };
}

function salesPixMenu(config) {
  const sales = config.sales || {};
  const pix = sales.pix || {};
  const channels = sales.channels || {};
  const embed = new EmbedBuilder()
    .setTitle("Configurações - Loja")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Pix**",
      `Modo: **${pix.mode === "mercadopago" ? "Mercado Pago" : "Manual"}**`,
      `Token Merc-Pago: ${pix.mercadoPagoToken ? "`configurado`" : "`N/A`"}`,
      `Pix Manual: ${pix.manualKey ? "`configurado`" : "`N/A`"}`,
      "",
      "**Cargos e canais**",
      `Cargos responsáveis: ${formatRoleIds(sales.managerRoleIds)}`,
      `Canal de aprovações: ${channels.approvalsChannelId ? `<#${channels.approvalsChannelId}>` : "`N/A`"}`,
      `Pendentes/canceladas: ${channels.pendingChannelId ? `<#${channels.pendingChannelId}>` : "`N/A`"}`,
      `Categoria venda: ${channels.saleCategoryId ? `<#${channels.saleCategoryId}>` : "`N/A`"}`,
      "",
      "**Observações**",
      "Use Resetar tudo para limpar token, Pix manual, cargos e canais desta tela."
    ].join("\n"));

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("sales:pixChannels").setLabel("Definir Canais").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:pixRoles").setLabel("Definir Cargos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:pixMp").setLabel("Mercado Pago").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:pixManual").setLabel("Pix Manual").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:pixMode").setLabel(pix.mode === "mercadopago" ? "Usar Pix Manual" : "Usar Mercado Pago").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("sales:pixResetAll").setLabel("Resetar tudo").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [row1, row2] };
}

function salesChannelsMenu(config) {
  const channels = config.sales?.channels || {};
  const embed = new EmbedBuilder()
    .setTitle("Configurações da Loja")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      `Canal de aprovações: ${channels.approvalsChannelId ? `<#${channels.approvalsChannelId}>` : "`N/A`"}`,
      `Compras pendentes/canceladas: ${channels.pendingChannelId ? `<#${channels.pendingChannelId}>` : "`N/A`"}`,
      `Categoria dos canais de venda: ${channels.saleCategoryId ? `<#${channels.saleCategoryId}>` : "`N/A`"}`,
      "",
      "Use os seletores abaixo para escolher cada informação."
    ].join("\n"));
  const select = new StringSelectMenuBuilder()
    .setCustomId("sales:channelField")
    .setPlaceholder("Seleção campo para configurar")
    .addOptions(
      { label: "Canal de aprovações", value: "approvalsChannelId" },
      { label: "Canal pendentes/canceladas", value: "pendingChannelId" },
      { label: "Categoria dos canais de venda", value: "saleCategoryId" }
    );
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:pix").setLabel("Voltar").setStyle(ButtonStyle.Primary)
  );
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select), row] };
}

function salesProductCreateMenu(config) {
  const embed = new EmbedBuilder()
    .setTitle("Cadastro de produtos")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "Preencha as informações do produto pelo botão abaixo.",
      "",
      "**Campos**",
      "Nome, descrição e valor."
    ].join("\n"));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("sales:productCreateModal").setLabel("Cadastrar Produto").setStyle(ButtonStyle.Success)
  );
  return { embeds: [embed], components: [row] };
}

function salesProductListMenu(config) {
  const products = config.sales?.products || {};
  const entries = Object.entries(products);
  const selectedId = config.sales?.selectedProductId && products[config.sales.selectedProductId]
    ? config.sales.selectedProductId
    : entries[0]?.[0];
  const selected = selectedId ? products[selectedId] : null;
  const embed = new EmbedBuilder()
    .setTitle("Gerenciador de produtos - Nox")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      `Produto Atual: ${selected ? `\`${selected.name}\`` : "`Nenhum`"}`,
      `Valor: **${selected ? formatCurrency(selected.price) : "R$ 0,00"}**`,
      `Descrição: ${selected?.description ? `\`${selected.description.slice(0, 80)}\`` : "`-`"}`,
      `Estoque: **${selected?.stock ?? "-"}**`,
      `Canal Venda: ${selected?.salePanelId ? "`configurado`" : "`Não informado!`"}`
    ].join("\n"));

  const options = entries.slice(0, 25).map(([id, product]) => ({
    label: product.name.slice(0, 100),
    value: id,
    description: formatCurrency(product.price).slice(0, 100),
    default: id === selectedId
  }));
  if (!options.length) options.push({ label: "Nenhum produto cadastrado", value: "none", description: "Cadastre um produto primeiro.", default: true });

  const select = new StringSelectMenuBuilder()
    .setCustomId("sales:productSelect")
    .setPlaceholder("Página 1 de 1")
    .setDisabled(!entries.length)
    .addOptions(options);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("sales:productOpen").setLabel("Abrir Produto").setStyle(ButtonStyle.Success).setDisabled(!selected)
  );
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select), row] };
}

function salesProductManageMenu(config, productId = null) {
  const products = config.sales?.products || {};
  const id = productId && products[productId] ? productId : config.sales?.selectedProductId;
  const product = id && products[id] ? products[id] : null;
  if (!product) return salesProductListMenu(config);

  const embed = new EmbedBuilder()
    .setTitle("Gerenciador de produtos - Nox")
    .setColor(normalizeColor(product.embed?.color || config.menuColor))
    .setDescription([
      `Produto Atual: \`${product.name}\``,
      `Valor: **${formatCurrency(product.price)}**`,
      `Pagamento: **${product.paymentMode === "budget" || product.sendQrCode === false ? "Orçamento" : "Valor fixo"}**`,
      `Descrição: ${product.description ? `\`${product.description.slice(0, 120)}\`` : "`Não informado!`"}`,
      `Estoque: **${product.stock ?? 0}**`,
      `Canal Venda: ${product.salePanelId ? "`configurado`" : "`Não informado!`"}`
    ].join("\n"));
  if (product.embed?.thumbnail) embed.setThumbnail(product.embed.thumbnail);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:productList").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("sales:productStockAdd").setLabel("Adicionar estoque").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productStockReset").setLabel("Resetar Estoque").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productEdit").setLabel("Editar produto").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productPanel").setLabel("Canal Venda").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:productSync").setLabel("Sincronizar").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productSub").setLabel("Sub-produtos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productEmbed").setLabel("Editar Embed").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:autoProduct").setLabel("AutoMsg Venda").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productDelete").setLabel("Deletar produto").setStyle(ButtonStyle.Danger)
  );
  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:logsProduct").setLabel("Log's Venda").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productPaymentMode").setLabel(product.paymentMode === "budget" || product.sendQrCode === false ? "Usar Valor Fixo" : "Usar Orçamento").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:productOption").setLabel("Opção do Menu").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row1, row2, row3] };
}

function salesLogsMenu(config) {
  const product = getSelectedSalesProduct(config);
  const logs = product?.saleLogs || {};
  const archiveMode = logs.closeMode !== "delete";
  const embed = new EmbedBuilder()
    .setTitle("Log's Venda")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      "**Como funciona**",
      "Configure onde os tickets de venda são abertos e o que acontece quando eles são fechados.",
      "",
      "**Modo Arquivo**",
      "O ticket abre na categoria de abertos. Quando for fechado, ele Não é apagado: o bot move para a categoria de fechados, remove o cliente, deixa o canal trancado apenas para os cargos responsáveis e mostra uma opção para reabrir o ticket.",
      "",
      "**Modo Log normal**",
      "O bot envia uma log detalhada no canal configurado e depois exclui o ticket, igual ao fechamento comum.",
      "",
      "**Configuração atual**",
      `Produto: **${product?.name || "Nenhum"}**`,
      `Modo fechamento: **${archiveMode ? "Arquivar em categoria" : "Log normal + apagar"}**`,
      `Abertura: **${logs.ticketMode === "topic" ? "Tópico privado" : "Canal em categoria"}**`,
      `Categoria abertos: ${logs.openCategoryId ? `<#${logs.openCategoryId}>` : "`N/A`"}`,
      `Categoria fechados: ${logs.closedCategoryId ? `<#${logs.closedCategoryId}>` : "`N/A`"}`,
      `Canal log normal: ${logs.logChannelId ? `<#${logs.logChannelId}>` : "`N/A`"}`
    ].join("\n"));

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:productOpen").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("sales:logsCloseMode").setLabel(archiveMode ? "Usar Log normal" : "Usar Arquivo").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:logsTicketMode").setLabel(logs.ticketMode === "topic" ? "Usar Categoria" : "Usar Tópico").setStyle(ButtonStyle.Secondary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:logsOpenCategory").setLabel("Categoria Abertos").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:logsClosedCategory").setLabel("Categoria Fechados").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("sales:logsChannel").setLabel("Canal Logs").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row1, row2] };
}

function salesAutoMessageMenu(config) {
  const auto = config.sales?.autoMessage || {};
  const embed = new EmbedBuilder()
    .setTitle("AutoMsg Venda")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      `Status: **${auto.enabled === false ? "Desativado" : "Ativado"}**`,
      "",
      auto.message ? `\`\`\`${String(auto.message).slice(0, 900)}\`\`\`` : "`Não configurada`"
    ].join("\n"));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("sales:productOpen").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("sales:autoToggle").setLabel(auto.enabled === false ? "Ativar" : "Desativar").setStyle(auto.enabled === false ? ButtonStyle.Success : ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("sales:autoEdit").setLabel("Editar Mensagem").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row] };
}

function ticketMenu(config, requester = null, botUser = null) {
  const panels = config.ticketPanels || {};
  const embed = panelHeader(config, requester, botUser)
    .setDescription([
      requester ? `Solicitado por: ${requester}` : null,
      `Tickets criados: **${Object.keys(panels).length}**`,
      "Selecione uma opção abaixo para configurar os tickets."
    ].filter(Boolean).join("\n"));

  const select = new StringSelectMenuBuilder()
    .setCustomId("ticket:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Criar Ticket", value: "create" },
      { label: "Gerenciar Ticket", value: "manage" }
    );

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] };
}

function ticketManageListMenu(config) {
  const t = config.ticket;
  const panels = config.ticketPanels || {};
  const selectedPanelId = t.selectedPanelId && panels[t.selectedPanelId] ? t.selectedPanelId : Object.keys(panels)[0];
  const selectedPanel = selectedPanelId ? panels[selectedPanelId] : null;
  const embed = new EmbedBuilder()
    .setTitle("Gerenciar Tickets")
    .setColor(normalizeColor(config.menuColor))
    .setDescription([
      `Tickets criados: **${Object.keys(panels).length}**`,
      `Seleção: **${selectedPanel ? selectedPanel.name : "nenhum"}**`,
      selectedPanel ? `Categoria: ${selectedPanel.categoryId ? `<#${selectedPanel.categoryId}>` : "`Não configurado`"}` : "Crie um ticket para começar.",
      selectedPanel ? `Canal do painel: ${selectedPanel.panelChannelId ? `<#${selectedPanel.panelChannelId}>` : "`Não configurado`"}` : null,
      selectedPanel ? `Cargos staff: ${formatRoles(selectedPanel)}` : null,
      selectedPanel ? `Log de tickets: ${selectedPanel.logChannelId ? `<#${selectedPanel.logChannelId}>` : "`Não configurado`"}` : null,
      selectedPanel ? `Título: **${selectedPanel.title}**` : null,
      selectedPanel ? `Cor: \`${selectedPanel.color || "#2B6CFF"}\`` : null,
      selectedPanel ? `Banner: ${getPanelBanner(selectedPanel) ? `[configurado](${getPanelBanner(selectedPanel)})` : "`Não configurado`"}` : null,
      selectedPanel ? `Thumbnail: ${getPanelThumbnail(selectedPanel) ? `[configurada](${getPanelThumbnail(selectedPanel)})` : "`Não configurado`"}` : null
    ].filter(Boolean).join("\n"));

  const options = Object.entries(panels).slice(0, 25).map(([id, panel]) => ({
    label: panel.name.slice(0, 100),
    value: id,
    description: (panel.title || "Painel de ticket").slice(0, 100),
    default: id === selectedPanelId
  }));

  if (!options.length) {
    options.push({
      label: "Nenhum ticket criado",
      value: "none",
      description: "Use Criar ticket para adicionar um painel.",
      default: true
    });
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId("ticket:selectPanel")
    .setPlaceholder("Tickets criados")
    .addOptions(options);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:backHome").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:openManage").setLabel("Abrir Gerenciador").setStyle(ButtonStyle.Success).setDisabled(!selectedPanel),
    new ButtonBuilder().setCustomId("ticket:renamePanel").setLabel("Renomear Ticket").setStyle(ButtonStyle.Secondary).setDisabled(!selectedPanel),
    closeEditorButton()
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(select),
      row
    ]
  };
}

function ticketManageMenu(config, panelId) {
  const panels = config.ticketPanels || {};
  const id = panelId && panels[panelId] ? panelId : config.ticket.selectedPanelId;
  const panel = id && panels[id] ? panels[id] : null;

  if (!panel) return ticketManageListMenu(config);

  const embed = new EmbedBuilder()
    .setTitle("Gerenciando um ticket!")
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setDescription([
      "**Informações**",
      `Canal Painel: ${panel.panelChannelId ? `<#${panel.panelChannelId}>` : "`N/A`"}`,
      `Canal Logs: ${panel.logChannelId ? `<#${panel.logChannelId}>` : "`N/A`"}`,
      `Categoria: ${panel.categoryId ? `<#${panel.categoryId}>` : "`N/A`"}`,
      `Ticket Reserva: ${panel.reserveCategoryId ? `<#${panel.reserveCategoryId}>` : "`N/A`"}`,
      `Cargos Responsáveis: ${formatRoles(panel)}`,
      "",
      "**Personalizar**",
      `Usar Tópico: **${panel.useTopic ? "Sim" : "Não"}**`,
      `Usar botão: **${panel.useButton ? "Sim" : "Não"}**`,
      `Menus de Seleção: **${panel.useSelectMenu ? "Sim" : "Não"}**`,
      `Limite por usuário: **${panel.ticketLimit === "panel" ? "Por painel" : "Global"}**`,
      `Tickets abertos: **${countOpenTickets(config, id)}**`,
      `Horários do ticket: **${panel.schedule || "N/A"}**`,
      `Mensagem Automática: **${panel.automaticMessage?.enabled === false ? "Não" : "Sim"}**`,
      "",
      "**Observações**",
      "Você pode usar tópicos ou canal de texto para o ticket, também pode usar um botão ou menu de seleção!"
    ].join("\n"));
  const thumbnail = getPanelThumbnail(panel);
  if (thumbnail) embed.setThumbnail(thumbnail);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:manageList").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:setCategory").setLabel("Setar Categoria").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:setRoles").setLabel("Cargos Responsáveis").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:toggleTopic").setLabel("Usar Tópico/Canal").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:toggleButton").setLabel("Usar Botão").setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:toggleSelect").setLabel("Menus de Seleção").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:schedule").setLabel("Horários").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:setLogs").setLabel("Definir Logs").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:appearance").setLabel("Editar Embed").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:images").setLabel("Imagens").setStyle(ButtonStyle.Secondary)
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:openTickets").setLabel("Tickets Abertos").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:renamePanel").setLabel("Renomear Ticket").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:toggleLimit").setLabel("Limite Usuário").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:deletePanel").setLabel("Deletar Ticket").setStyle(ButtonStyle.Danger),
    closeEditorButton()
  );

  const row4 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:automaticMessage").setLabel("Mensagem Automática").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:reserveCategory").setLabel("Ticket Reserva").setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row1, row2, row3, row4] };
}

function ticketAutomaticMessageMenu(config, panelId) {
  const panels = config.ticketPanels || {};
  const id = panelId && panels[panelId] ? panelId : config.ticket.selectedPanelId;
  const panel = id && panels[id] ? panels[id] : null;
  if (!panel) return ticketManageListMenu(config);

  const automaticMessage = panel.automaticMessage || defaultTicketAutomaticMessage();
  const enabled = automaticMessage.enabled !== false;
  const preview = new EmbedBuilder()
    .setTitle(String(automaticMessage.title || "Assistente Virtual da Nox").slice(0, 256))
    .setDescription(String(automaticMessage.description || defaultTicketAutomaticMessage().description).slice(0, 4096))
    .setColor(normalizeColor(automaticMessage.color || panel.color || config.menuColor));
  if (automaticMessage.thumbnail) preview.setThumbnail(automaticMessage.thumbnail);
  if (automaticMessage.image) preview.setImage(automaticMessage.image);

  const status = new EmbedBuilder()
    .setTitle("Mensagem Automática")
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setDescription([
      `Status: **${enabled ? "Ativada" : "Desativada"}**`,
      `Ticket: **${panel.name || panel.title || "Ticket"}**`,
      "",
      "Esta embed é enviada separadamente dentro do ticket logo depois da embed interna."
    ].join("\n"));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:openManage").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:automaticToggle").setLabel(enabled ? "Desativar" : "Ativar").setStyle(enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("ticket:automaticEdit").setLabel("Editar Embed").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:automaticReset").setLabel("Resetar").setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [status, preview], components: [row] };
}

function defaultTicketAutomaticMessage() {
  return {
    enabled: true,
    title: "Assistente Virtual da Nox",
    description: "Olá, sou o Assistente Virtual da Nox.\n\nTenho algumas perguntas para te fazer. Elas precisam ser respondidas para agilizar seu atendimento.",
    color: "#2B6CFF"
  };
}

function ticketEmbedOverviewMenu(config, panelId) {
  const panel = getPanel(config, panelId);
  if (!panel) return ticketManageListMenu(config);
  const embed = new EmbedBuilder()
    .setTitle("Leia atentamente!")
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setDescription([
      "**Embed Painel**",
      "será a mensagem que irá para o canal onde os usuários irão interagir para abrir um ticket!",
      "",
      "**Embed Interna**",
      "Será a mensagem enviada dentro do ticket do usuário após aberto.",
      "",
      "**OBS:** Você precisa configurar os dois antes de enviar o painel.",
      "",
      "**O sistema agora usa Components V2** com suporte a galerias, separadores e textos!"
    ].join("\n"))
    .setFooter({ text: panel.name || "Nox Tweaks" });
  const thumbnail = getPanelThumbnail(panel);
  if (thumbnail) embed.setThumbnail(thumbnail);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:openManage").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:embedPanel").setLabel("Embed Painel").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:embedInternal").setLabel("Embed Interna").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:sendPanel").setLabel("Enviar Painel").setStyle(ButtonStyle.Success),
    closeEditorButton()
  );
  return { embeds: [embed], components: [row] };
}

function ticketEmbedConfigMenu(config, kind) {
  const panel = getPanel(config);
  if (!panel) return ticketManageListMenu(config);
  const data = getTicketEmbedData(panel, kind);
  const embed = buildTicketConfigPreview(panel, data, kind, config);

  const addSelect = new StringSelectMenuBuilder()
    .setCustomId(`ticket:embedAdd:${kind}`)
    .setPlaceholder("Adicionar item")
    .addOptions(
      { label: "Texto / Seção", value: "text", description: "Adiciona título, descrição e thumbnail opcional" },
      { label: "Galeria (imagens na embed)", value: "gallery", description: "Adiciona até 10 imagens por upload ou links" },
      { label: "Separador (linha/espaço)", value: "separator", description: "Adiciona separador com linha ou somente espaço" },
      { label: "Remover item selecionado", value: "remove", description: "Remove o item escolhido no menu de editar" },
      { label: "Resetar tudo", value: "reset", description: "Limpa todas as configurações da embed" }
    );

  const items = normalizeEmbedItems(data.items || []);
  const editSelect = new StringSelectMenuBuilder()
    .setCustomId(`ticket:embedEdit:${kind}`)
    .setPlaceholder("Editar item")
    .setDisabled(!items.length)
    .addOptions(items.length ? items.slice(0, 25).map((item, index) => ({
      label: `${index + 1}. ${item.type === "separator" ? "Separador" : item.title || item.type || "Item"}`.slice(0, 100),
      value: item.id
    })) : [{ label: "Nenhum item criado", value: "none" }]);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ticket:embedColor:${kind}`).setLabel("Cor").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`ticket:embedSave:${kind}`).setLabel("Salvar").setStyle(ButtonStyle.Success),
    closeEditorButton()
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(addSelect),
      new ActionRowBuilder().addComponents(editSelect),
      row
    ]
  };
}

function normalizeEmbedItems(items) {
  return (items || [])
    .filter(item => item && typeof item === "object")
    .map((item, index) => ({
      ...item,
      id: item.id || `legacy_item_${index}`
    }));
}

function getTicketEmbedData(panel, kind) {
  if (kind === "internal") {
    return panel.internalEmbed || { color: panel.color || "#2B6CFF", items: [{ id: "item_default", type: "text", title: "Aguarde um Adm falar com você.", description: "" }] };
  }
  return panel.panelEmbed || {
    color: panel.color || "#2B6CFF",
    items: [{ id: "item_default", type: "text", title: panel.title || "Título do Ticket", description: panel.description || "" }]
  };
}

function buildTicketConfigPreview(panel, data, kind, config) {
  const firstText = (data.items || []).find(item => item.type === "text");
  const embed = new EmbedBuilder()
    .setColor(normalizeColor(data.color || panel.color || config.menuColor))
    .setDescription(renderTicketEmbedItems(data.items || [], kind === "panel" ? panel.description : panel.openMessage));
  const gallery = (data.items || []).find(item => item.type === "gallery");
  const banner = getPanelBanner(panel);
  if (gallery?.images?.[0]) embed.setImage(gallery.images[0]);
  else if (banner && kind === "panel") embed.setImage(banner);
  if (firstText?.thumbnail) embed.setThumbnail(firstText.thumbnail);
  else if (getPanelThumbnail(panel)) embed.setThumbnail(getPanelThumbnail(panel));
  return embed;
}

function renderTicketEmbedItems(items, fallback) {
  if (!items.length) return fallback || "Configure esta embed.";
  return items.map(item => {
    if (item.type === "separator") return renderTicketSeparator(item);
    if (item.type === "gallery") return "";
    return renderTicketTextItem(item);
  }).filter(Boolean).join("\n") || fallback || "Configure esta embed.";
}

function renderTicketTextItem(item) {
  return [
    item.title ? renderHeading(item.title) : null,
    item.description || null
  ].filter(Boolean).join("\n");
}

function renderHeading(value) {
  const text = String(value || "").trim();
  return text.startsWith("#") ? text : `# ${text}`;
}

function renderTicketSeparator(item) {
  const spacing = item.size === "grande" ? "\n\n" : "\n";
  return item.line ? `${EMBED_SEPARATOR_LINE}${spacing}` : spacing;
}

function ticketSelectMenuPanel(config, panelId) {
  const panel = getPanel(config, panelId);
  if (!panel) return ticketManageListMenu(config);

  const options = panel.selectOptions || [];
  const embed = new EmbedBuilder()
    .setTitle(panel.title || "Título do Ticket")
    .setDescription([
      panel.description || "Uma descrição boladona sobre o ticket.",
      "O menu de seleção abaixo simula o que ficará no seu ticket após configurado!",
      "",
      options.length ? "**OBS:** Selecione uma opção para gerenciar." : "**OBS:** Você precisa adicionar opções ao menu de seleção!"
    ].join("\n"))
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setFooter({ text: panel.name || "Nox Tweaks" });
  const thumbnail = getPanelThumbnail(panel);
  if (thumbnail) embed.setThumbnail(thumbnail);

  const select = new StringSelectMenuBuilder()
    .setCustomId("ticket:selectOptionOpen")
    .setPlaceholder("Selecione uma opção...")
    .setDisabled(!options.length)
    .addOptions(...(options.length ? options.slice(0, 25).map(option => ({
      label: option.title.slice(0, 100),
      value: option.id,
      description: (option.description || "Sem descrição").slice(0, 100),
      emoji: cleanEmoji(option.emoji)
    })) : [{ label: "Nenhuma opção criada", value: "none" }]));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:openManage").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:selectAdd").setLabel("Adicionar Opções").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:selectRemove").setLabel("Remover Opções").setStyle(ButtonStyle.Secondary).setDisabled(!options.length),
    closeEditorButton()
  );

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select), row] };
}

function ticketSelectOptionMenu(config, optionId) {
  const panel = getPanel(config);
  if (!panel) return ticketManageListMenu(config);
  const option = (panel.selectOptions || []).find(item => item.id === optionId) || panel.selectOptions?.[0];
  if (!option) return ticketSelectMenuPanel(config, panel.id);

  const embed = new EmbedBuilder()
    .setTitle(`Gerenciando menu de seleção - ${option.title}`)
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setDescription([
      "**Informações**",
      `Título: ${option.title || "N/A"}`,
      `Descrição: ${option.description || "`N/A`"}`,
      `Emoji: ${option.emoji || "`N/A`"}`,
      `Categoria: ${option.categoryId ? `<#${option.categoryId}>` : "`Padrão do painel`"}`,
      `Prefixo canal: **${option.channelPrefix || "ticket"}**`,
      "",
      "**Personalizar**",
      `Cargos Responsáveis: ${formatRoles({ staffRoleIds: option.roleIds || [] })}`,
      `Embed: **${option.embed?.title || "Padrão"}**`,
      "",
      "**Observações**",
      "Aqui você pode personalizar cada menu de seleção, editando a embed interna, cargos responsáveis, etc."
    ].join("\n"));
  const thumbnail = getPanelThumbnail(panel);
  if (thumbnail) embed.setThumbnail(thumbnail);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:toggleSelect").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:selectEdit").setLabel("Editar Menu").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:selectRoles").setLabel("Cargos Responsáveis").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:selectAdvanced").setLabel("Config Avançada").setStyle(ButtonStyle.Secondary),
    closeEditorButton()
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:selectEmbed").setLabel("Embed Interna").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:selectRemoveCurrent").setLabel("Remover Opção").setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row, row2] };
}

function ticketButtonMenu(config, panelId) {
  const panel = getPanel(config, panelId);
  if (!panel) return ticketManageListMenu(config);
  const button = panel.button || {};
  const embed = new EmbedBuilder()
    .setTitle(panel.title || "Título do Ticket")
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setDescription([
      button.description || panel.description || "Uma descrição boladona sobre o ticket.",
      "O botão abaixo simula o botão que ficará no seu ticket após configurado!",
      "",
      "**OBS: Após configurar, clique em salvar botão!**"
    ].join("\n"))
    .setFooter({ text: panel.name || "Nox Tweaks" });
  const thumbnail = getPanelThumbnail(panel);
  if (thumbnail) embed.setThumbnail(thumbnail);

  const preview = new ActionRowBuilder().addComponents(
    applyButtonEmoji(new ButtonBuilder()
      .setCustomId("ticket:buttonPreview")
      .setLabel(button.label || "Abrir Ticket")
      .setStyle(buttonStyle(button.color))
      .setDisabled(true), button.emoji)
  );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:openManage").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:buttonDescription").setLabel("Editar Descrição").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:buttonEmoji").setLabel("Editar Emoji").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:buttonColor").setLabel("Editar Cor").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:buttonSave").setLabel("Salvar Botão").setStyle(ButtonStyle.Success)
  );

  const closeRow = new ActionRowBuilder().addComponents(closeEditorButton());

  return { embeds: [embed], components: [preview, row, closeRow] };
}

function closeEditorButton() {
  return new ButtonBuilder()
    .setCustomId("ticket:closeEditor")
    .setLabel("Apagar Painel")
    .setStyle(ButtonStyle.Danger);
}

function ticketImageMenu(config, panelId) {
  const panel = getPanel(config, panelId);
  if (!panel) return ticketManageListMenu(config);
  const banner = getPanelBanner(panel);
  const thumbnail = getPanelThumbnail(panel);
  const embed = new EmbedBuilder()
    .setTitle("Imagens do Ticket")
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setDescription([
      `Banner: ${banner ? `[configurado](${banner})` : "`Não configurado`"}`,
      `Thumbnail: ${thumbnail ? `[configurada](${thumbnail})` : "`Não configurado`"}`,
      "",
      "Use banner para a imagem grande da embed e thumbnail para a imagem pequena no canto."
    ].join("\n"));
  if (banner) embed.setImage(banner);
  if (thumbnail) embed.setThumbnail(thumbnail);

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:imageBanner").setLabel("Definir Banner").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:imageThumbnail").setLabel("Definir Thumbnail").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:imageRemove").setLabel("Remover Imagens").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("ticket:previewPanel").setLabel("Preview").setStyle(ButtonStyle.Primary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:openManage").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    closeEditorButton()
  );
  return { embeds: [embed], components: [row1, row2] };
}

function ticketOpenListMenu(config, panelId) {
  const panel = getPanel(config, panelId);
  if (!panel) return ticketManageListMenu(config);
  const openTickets = Object.entries(config.tickets || {})
    .filter(([, ticket]) => ticket?.open && ticket.panelId === panel.id)
    .slice(0, 20);
  const embed = new EmbedBuilder()
    .setTitle("Tickets Abertos")
    .setColor(normalizeColor(panel.color || config.menuColor))
    .setDescription(openTickets.length ? openTickets.map(([channelId, ticket], index) => [
      `**${index + 1}.** <#${channelId}>`,
      `Dono: <@${ticket.ownerId}>`,
      `Assumido por: ${ticket.claimedBy ? `<@${ticket.claimedBy}>` : "`ninguém`"}`,
      `Aberto: <t:${Math.floor((ticket.createdAt || Date.now()) / 1000)}:R>`
    ].join(" | ")).join("\n") : "Nenhum ticket aberto neste painel.");
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:openManage").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    closeEditorButton()
  );
  return { embeds: [embed], components: [row] };
}

function getPanelBanner(panel) {
  return panel.bannerImage || panel.image || null;
}

function getPanelThumbnail(panel) {
  return panel.thumbnailImage || null;
}

function countOpenTickets(config, panelId) {
  return Object.values(config.tickets || {}).filter(ticket => ticket?.open && ticket.panelId === panelId).length;
}

function getPanel(config, panelId = null) {
  const panels = config.ticketPanels || {};
  const id = panelId && panels[panelId] ? panelId : config.ticket.selectedPanelId;
  return id && panels[id] ? { id, ...panels[id] } : null;
}

function buttonStyle(style) {
  const styles = {
    Primary: ButtonStyle.Primary,
    Secondary: ButtonStyle.Secondary,
    Success: ButtonStyle.Success,
    Danger: ButtonStyle.Danger
  };
  return styles[style] || ButtonStyle.Success;
}

function applyButtonEmoji(button, emoji) {
  const safeEmoji = cleanEmoji(emoji);
  return safeEmoji ? button.setEmoji(safeEmoji) : button;
}

function cleanEmoji(value) {
  const emoji = String(value || "").trim();
  if (!emoji) return null;
  if (/^<a?:\w{2,32}:\d{17,20}>$/.test(emoji)) return emoji;
  if (/^\d{17,20}$/.test(emoji)) return emoji;
  if (!/[a-zA-Z0-9_]/.test(emoji) && emoji.length <= 8) return emoji;
  return null;
}

function legacyTicketPanel(config) {
  return {
    id: "default",
    name: "Ticket padrão",
    categoryId: config.ticket.categoryId,
    panelChannelId: config.ticket.panelChannelId,
    staffRoleId: config.ticket.staffRoleId,
    logChannelId: config.ticket.logChannelId,
    title: config.ticket.title,
    description: config.ticket.description,
    color: config.ticket.color,
    image: config.ticket.image,
    bannerImage: config.ticket.bannerImage || config.ticket.image,
    thumbnailImage: config.ticket.thumbnailImage || null,
    openMessage: config.ticket.openMessage
  };
}

function formatRoles(panel) {
  const roles = panel.staffRoleIds?.length ? panel.staffRoleIds : (panel.staffRoleId ? [panel.staffRoleId] : []);
  return roles.length ? roles.map(roleId => `<@&${roleId}>`).join(", ") : "`N/A`";
}

function formatRoleIds(roleIds = []) {
  return roleIds.length ? roleIds.map(roleId => `<@&${roleId}>`).join(", ") : "`N/A`";
}

function formatCurrency(value) {
  const amount = Number(value) || 0;
  return amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function getSelectedSalesProduct(config) {
  const products = config.sales?.products || {};
  const id = config.sales?.selectedProductId && products[config.sales.selectedProductId]
    ? config.sales.selectedProductId
    : Object.keys(products)[0];
  return id ? products[id] : null;
}

function getSelectedTicketPanel(config) {
  const panels = config.ticketPanels || {};
  const selectedPanelId = config.ticket.selectedPanelId && panels[config.ticket.selectedPanelId]
    ? config.ticket.selectedPanelId
    : Object.keys(panels)[0];

  if (!selectedPanelId) return legacyTicketPanel(config);
  return { id: selectedPanelId, ...panels[selectedPanelId] };
}

function ticketPanelMenu(config) {
  const panel = getSelectedTicketPanel(config);
  const embed = new EmbedBuilder()
    .setTitle(panel.title)
    .setDescription(panel.description)
    .setColor(normalizeColor(panel.color));
  const banner = getPanelBanner(panel);
  const thumbnail = getPanelThumbnail(panel);
  if (banner) embed.setImage(banner);
  if (thumbnail) embed.setThumbnail(thumbnail);
  return embed;
}

function oldTicketMenu(config) {
  const t = config.ticket;
  const embed = new EmbedBuilder()
    .setTitle("Ticket")
    .setColor(0x2b6cff)
    .setDescription([
      `Categoria: ${t.categoryId ? `<#${t.categoryId}>` : "`Não configurado`"}`,
      `Canal do painel: ${t.panelChannelId ? `<#${t.panelChannelId}>` : "`Não configurado`"}`,
      `Cargo staff: ${t.staffRoleId ? `<@&${t.staffRoleId}>` : "`Não configurado`"}`,
      `Log de tickets: ${t.logChannelId ? `<#${t.logChannelId}>` : "`Não configurado`"}`,
      `Título: **${t.title}**`,
      `Cor: \`${t.color || "#2B6CFF"}\``,
      `Imagem/GIF: ${t.image ? `[configurada](${t.image})` : "`Não configurado`"}`
    ].join("\n"));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket:config").setLabel("Canais/Cargos").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:appearance").setLabel("Aparencia").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:sendPanel").setLabel("Enviar painel").setStyle(ButtonStyle.Success)
  );

  return { embeds: [embed], components: [row] };
}

function embedMenu(config, requester = null, botUser = null) {
  const embed = panelHeader(config, requester, botUser);
  const select = new StringSelectMenuBuilder()
    .setCustomId("embed:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Editar embed", value: "config" },
      { label: "Enviar neste canal", value: "send" },
      { label: "Editor avançado", value: "builder" },
      { label: "Salvar template", value: "saveTemplate" },
      { label: "Carregar template", value: "loadTemplate" },
      { label: "Limpar embed", value: "clear" }
    );
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] };
}

function customizeMenu(config, requester = null, botUser = null) {
  const embed = panelHeader(config, requester, botUser)
    .setDescription([
      requester ? `Solicitado por: ${requester}` : null,
      "**Informações do Bot**",
      `Prefix: \`${config.prefix}\``,
      `Idioma: \`${config.language || "pt-br"}\``,
      `Cor Embed: \`${config.menuColor || "#2B6CFF"}\``
    ].filter(Boolean).join("\n"));

  const select = new StringSelectMenuBuilder()
    .setCustomId("custom:open")
    .setPlaceholder("Voltar para o Início")
    .addOptions(
      { label: "Voltar para o Início", value: "inicio" },
      { label: "Alterar Idioma", value: "language" },
      { label: "Alterar Prefixo", value: "prefix" },
      { label: "Alterar Cor Embed", value: "defaultEmbed" },
      { label: "Alterar Nickname", value: "nickname" },
      { label: "Alterar Avatar", value: "iconFile" },
      { label: "Alterar Banner", value: "bannerFile" }
    );

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] };
}

function navigationRow(current = "inicio") {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("menu:navigate")
      .setPlaceholder("Voltar para o Início")
      .addOptions(
        { label: "Voltar para o Início", value: "inicio", default: current === "inicio" },
        { label: "Personalizar", value: "personalizar", default: current === "personalizar" },
        { label: "Segurança", value: "seguranca", default: current === "seguranca" },
        { label: "Servidor", value: "servidor", default: current === "servidor" },
        { label: "Comunidade", value: "comunidade", default: current === "comunidade" },
        { label: "Ticket", value: "ticket", default: current === "ticket" },
        { label: "Ticket Venda", value: "sales", default: current === "sales" },
        { label: "Feedback", value: "feedback", default: current === "feedback" },
        { label: "Relatórios", value: "reports", default: current === "reports" },
        { label: "Embed", value: "embed", default: current === "embed" },
        { label: "Log", value: "log", default: current === "log" }
      )
  );
}

function buildCustomEmbed(config) {
  const data = config.embed;
  const embed = new EmbedBuilder()
    .setDescription(renderEmbedHeadingDescription(data.title || "Nox Tweaks", data.description || "Configure esta embed pelo menu."))
    .setColor(normalizeColor(data.color))
    .setTimestamp();
  if (data.footer) embed.setFooter({ text: data.footer });
  if (data.author) embed.setAuthor({ name: data.author });
  if (data.image) embed.setImage(data.image);
  if (data.thumbnail) embed.setThumbnail(data.thumbnail);
  for (const field of (data.fields || []).slice(0, 25)) {
    if (field?.name && field?.value) embed.addFields({ name: field.name, value: field.value, inline: Boolean(field.inline) });
  }
  return embed;
}

function renderEmbedHeadingDescription(title, description) {
  return [
    title ? renderHeading(title) : null,
    description || null
  ].filter(Boolean).join("\n");
}

module.exports = {
  buildCustomEmbed,
  communityMenu,
  communitySectionMenu,
  customizeMenu,
  embedMenu,
  feedbackMenu,
  getSelectedTicketPanel,
  logMenu,
  mainMenu,
  messageCleanupMenu,
  reportsMenu,
  salesAutoMessageMenu,
  salesChannelsMenu,
  salesLogsMenu,
  salesMenu,
  salesPixMenu,
  salesFeedbackMenu,
  salesReportsMenu,
  salesProductCreateMenu,
  salesProductListMenu,
  salesProductManageMenu,
  salesTicketAutomaticMessageMenu,
  salesTicketButtonMenu,
  salesTicketEmbedConfigMenu,
  salesTicketEmbedOverviewMenu,
  salesTicketImageMenu,
  salesTicketManageListMenu,
  salesTicketManageMenu,
  salesTicketMenu,
  salesTicketOpenListMenu,
  salesTicketSelectMenuPanel,
  salesTicketSelectOptionMenu,
  securityMenu,
  securityOptionMenu,
  serverSectionMenu,
  serverMenu,
  ticketManageListMenu,
  ticketManageMenu,
  ticketAutomaticMessageMenu,
  ticketImageMenu,
  ticketOpenListMenu,
  ticketButtonMenu,
  ticketEmbedConfigMenu,
  ticketEmbedOverviewMenu,
  ticketPanelMenu,
  ticketSelectMenuPanel,
  ticketSelectOptionMenu,
  ticketMenu
};
