import "dotenv/config";
import { REST, Routes } from "discord.js";
import * as linkCommand from "./commands/link";
import * as balanceCommand from "./commands/balance";
import * as payCommand from "./commands/pay";
import * as addressCommand from "./commands/address";
import * as historyCommand from "./commands/history";

const commands = [
  linkCommand.data.toJSON(),
  balanceCommand.data.toJSON(),
  payCommand.data.toJSON(),
  addressCommand.data.toJSON(),
  historyCommand.data.toJSON(),
];

const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN!);

async function main() {
  const clientId = process.env.DISCORD_CLIENT_ID!;
  const guildId = process.env.DISCORD_GUILD_ID;

  console.log(`🔄 Registering ${commands.length} commands...`);

  let data: any;
  if (guildId) {
    data = await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
    console.log(`✅ Registered to guild: ${guildId}`);
  } else {
    data = await rest.put(Routes.applicationCommands(clientId), { body: commands });
    console.log("✅ Registered globally (may take 1 hour to appear)");
  }

  console.log("\n📋 Commands registered:");
  for (const cmd of data) {
    console.log(`   /${cmd.name} — ${cmd.description}`);
  }
}

main().catch((err) => {
  console.error("❌ Registration failed:", err);
  process.exit(1);
});