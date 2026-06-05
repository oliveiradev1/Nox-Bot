const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");

function communityProfileBadgeMenu(config, profileBadges = {}, panelHeader) {
  const definitions = Array.isArray(profileBadges.definitions) ? profileBadges.definitions : [];
  const assignments = profileBadges.assignments || {};
  const enabled = profileBadges.enabled !== false;

  const previewLines = definitions.length
    ? definitions.slice(0, 8).map(def => {
        const badgeId = String(def.id || "").trim();
        const holders = Array.isArray(assignments[badgeId]) ? assignments[badgeId] : [];
        const holderText = holders.length ? holders.slice(0, 5).map(id => `<@${id}>`).join(", ") : "ninguém";
        const holderSuffix = holders.length > 5 ? ` e mais ${holders.length - 5}` : "";
        return `• **${def.name || def.id || "Badge"}** \`${badgeId || "sem-id"}\` - ${holders.length} membro(s): ${holderText}${holderSuffix}`;
      })
    : ["Nenhuma badge criada ainda."];

  const embed = panelHeader(config)
    .setTitle("Badge Perfil")
    .setDescription([
      "**Informações**",
      "Crie badges personalizadas com nome e emoji do servidor.",
      "Depois atribua a um membro e ela passa a aparecer no perfil dele.",
      "",
      `Status: **${enabled ? "Ativado" : "Desativado"}**`,
      `Badges criadas: **${definitions.length}**`,
      "",
      "**Badges salvas**",
      ...previewLines,
      "",
      "**Dica**",
      "No emoji, envie algo como `<:nome:123456789012345678>` ou um emoji normal."
    ].join("\n"));

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("community:back").setLabel("Voltar").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("community:profileBadges:toggle").setLabel(enabled ? "Desativar" : "Ativar").setStyle(enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId("community:profileBadges:create").setLabel("Criar Badge").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:profileBadges:assign").setLabel("Atribuir Badge").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("community:profileBadges:remove").setLabel("Remover Badge").setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row1] };
}

module.exports = { communityProfileBadgeMenu };
