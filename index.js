require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Partials
} = require("discord.js");
const { registerEvents } = require("./src/events/registerEvents");
const { initDatabase, closeDatabase } = require("./src/database/guildStore");
const { initProfileStore } = require("./src/database/profileStore");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

registerEvents(client);

process.on("unhandledRejection", error => console.error(error));
process.on("uncaughtException", error => console.error(error));

async function main() {
  if (!process.env.DISCORD_TOKEN) {
    console.error("Defina DISCORD_TOKEN no .env ou nas variaveis da SquareCloud/Vercel.");
    process.exit(1);
  }

  await initDatabase();
  await initProfileStore();
  await client.login(process.env.DISCORD_TOKEN);
}

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`Recebido ${signal}. Encerrando o bot...`);
  client.destroy();
  await closeDatabase().catch(error => console.error("Erro ao fechar o banco:", error));
  process.exit(0);
}

if (require.main === module) {
  main().catch(error => {
    console.error("Falha ao iniciar o bot:", error);
    process.exit(1);
  });

  // A Vercel (Daemon) e a SquareCloud enviam SIGTERM antes de parar a instância.
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = { main, shutdown };
