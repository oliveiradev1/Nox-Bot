const { getGuildConfig } = require("../../database/guildStore");
const { sendLog, userLogEmbed, logEmbed } = require("../../utils/logs");
const { formatWelcome } = require("../helpers/common");
const { isTrustedActor, quarantineBotMember } = require("../../systems/security/ops");

function registerMemberEvents(client) {
  client.on("guildMemberAdd", async (member) => {
    const config = getGuildConfig(member.guild.id);
    if (member.user.bot && config.security.enabled && config.security.antiBotJoin && !isTrustedActor(config, member.id, true)) {
      const blocked = await member.ban({ reason: "Anti bot join Nox Tweaks" }).catch(() => null);
      if (!blocked) await member.kick("Anti bot join Nox Tweaks").catch(() => null);
      await sendLog(member.guild, "antiBot", userLogEmbed("Anti bot join", member, [
        `Ação: **bot ${blocked ? "banido" : "expulso"} automáticamente**`
      ], config.menuColor));
      return;
    }
    if (member.user.bot) {
      await quarantineBotMember(member);
    }

    const autoRoleId = member.user.bot ? config.autoRole.botRoleId : config.autoRole.roleId;
    if (config.autoRole.enabled && autoRoleId && (!member.user.bot || config.autoRole.includeBots || config.autoRole.botRoleId)) {
      const role = member.guild.roles.cache.get(autoRoleId);
      if (role) {
        await member.roles.add(role, "Autocargo Nox Tweaks")
          .then(() => sendLog(member.guild, "roleAdd", userLogEmbed("Autocargo aplicado", member, [`Cargo: ${role}`], config.menuColor)))
          .catch(() => sendLog(member.guild, "roleAdd", userLogEmbed("Falha no autocargo", member, [
            `Cargo: ${role}`,
            "Verifique minha permissão e hierarquia."
          ], config.menuColor)));
      }
    }

    if (config.welcome?.enabled && config.welcome.channelId) {
      const channel = member.guild.channels.cache.get(config.welcome.channelId);
      if (channel?.isTextBased()) {
        const text = formatWelcome(config.welcome.message, member);
        const embed = logEmbed("Bem-vindo", text, config.menuColor);
        if (config.welcome.image) embed.setImage(config.welcome.image);
        const payload = config.welcome.mode === "Embed" ? { embeds: [embed] } : { content: text };
        const sent = await channel.send(payload).catch(() => null);
        const deleteAfter = Number(config.welcome.deleteAfter) || 0;
        if (sent && deleteAfter > 0) setTimeout(() => sent.delete().catch(() => null), deleteAfter * 1000);
      }
    }

    if (config.welcome?.dmEnabled) {
      await member.send({ content: formatWelcome(config.welcome.message, member) }).catch(() => null);
    }

    await sendLog(member.guild, "memberJoin", userLogEmbed("Membro entrou", member, [
      "Ação: **entrou no servidor**",
      `Conta criada: <t:${Math.floor(member.user.createdTimestamp / 1000)}:F>`
    ], config.menuColor));
  });

  client.on("guildMemberRemove", async (member) => {
    const config = getGuildConfig(member.guild.id);
    await sendLog(member.guild, "memberLeave", userLogEmbed("Membro saiu", member, [
      "Ação: **saiu do servidor**",
      member.joinedTimestamp ? `Entrou no servidor: <t:${Math.floor(member.joinedTimestamp / 1000)}:F>` : null
    ], config.menuColor));
  });

  client.on("guildMemberUpdate", async (oldMember, newMember) => {
    const config = getGuildConfig(newMember.guild.id);
    const added = newMember.roles.cache.filter(role => !oldMember.roles.cache.has(role.id));
    const removed = oldMember.roles.cache.filter(role => !newMember.roles.cache.has(role.id));
    for (const role of added.values()) await sendLog(newMember.guild, "roleAdd", userLogEmbed("Cargo adicionado", newMember, [`Cargo: ${role}`], config.menuColor));
    for (const role of removed.values()) await sendLog(newMember.guild, "roleRemove", userLogEmbed("Cargo removido", newMember, [`Cargo: ${role}`], config.menuColor));
    if (!oldMember.communicationDisabledUntil && newMember.communicationDisabledUntil) {
      await sendLog(newMember.guild, "muteText", userLogEmbed("Membro silenciado", newMember, [
        `Até: <t:${Math.floor(newMember.communicationDisabledUntil.getTime() / 1000)}:F>`
      ], config.menuColor));
    }
    if (oldMember.communicationDisabledUntil && !newMember.communicationDisabledUntil) {
      await sendLog(newMember.guild, "muteText", userLogEmbed("Silenciamento removido", newMember, [
        "Ação: **timeout removido**"
      ], config.menuColor));
    }
    if (!oldMember.premiumSince && newMember.premiumSince && config.autoRole.enabled && config.autoRole.boosterRoleId) {
      const role = newMember.guild.roles.cache.get(config.autoRole.boosterRoleId);
      if (role) await newMember.roles.add(role, "Autocargo booster Nox Tweaks").catch(() => null);
    }
    if (!oldMember.premiumSince && newMember.premiumSince) {
      const boosterCount = newMember.guild.premiumSubscriptionCount || 0;
      const tier = newMember.guild.premiumTier ? `Nível ${newMember.guild.premiumTier}` : "Sem nível";
      await sendLog(newMember.guild, "booster", userLogEmbed("Novo impulso no servidor", newMember, [
        "Ação: **impulsionou o servidor**",
        `Boost desde: <t:${Math.floor(newMember.premiumSinceTimestamp / 1000)}:F>`,
        `Total de boosts: **${boosterCount}**`,
        `Nível do servidor: **${tier}**`
      ], "#ff73c7"));
    }
  });
}

module.exports = {
  registerMemberEvents
};

