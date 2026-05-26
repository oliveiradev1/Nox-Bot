function formatWelcome(template, member) {
  return String(template || "Bem-vindo {member} ao {servername}!")
    .replaceAll("{member}", `${member}`)
    .replaceAll("{username}", member.user.username)
    .replaceAll("{servername}", member.guild.name);
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = {
  formatWelcome,
  wait
};

