import * as dotenv from "dotenv";
import * as path from "path";
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
import { Client, GatewayIntentBits, Collection, Events, ChatInputCommandInteraction } from "discord.js";
import * as linkCommand from "./commands/link";
import * as balanceCommand from "./commands/balance";
import * as payCommand from "./commands/pay";
import * as addressCommand from "./commands/address";
import * as historyCommand from "./commands/history";
import { prisma } from "./utils/db";
import express from "express";

// ── Validate env ──────────────────────────────────────────────────────────────
const REQUIRED = ["DISCORD_TOKEN", "DISCORD_CLIENT_ID", "CIRCLE_API_KEY", "CIRCLE_ENTITY_SECRET", "DATABASE_URL"];
for (const key of REQUIRED) {
  if (!process.env[key]) { console.error(`❌ Missing: ${key}`); process.exit(1); }
}

// ── Discord client ────────────────────────────────────────────────────────────
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMembers,
  ],
});

// ── Command registry ──────────────────────────────────────────────────────────
type CommandModule = {
  data: { name: string; toJSON: () => object };
  execute: (interaction: ChatInputCommandInteraction) => Promise<any>;
};

const commands = new Collection<string, CommandModule>();
const modules: CommandModule[] = [linkCommand, balanceCommand, payCommand, addressCommand, historyCommand];
for (const mod of modules) {
  commands.set(mod.data.name, mod);
  console.log(`✅ Loaded: /${mod.data.name}`);
}

// ── Ready event ───────────────────────────────────────────────────────────────
client.once(Events.ClientReady, async (readyClient) => {
  console.log(`\n🤖 ArcPay Bot online: ${readyClient.user.tag}`);
  console.log(`📡 Servers: ${readyClient.guilds.cache.size}`);
  console.log(`⚡ Arc Testnet | Chain 5042002 | Gas in USDC\n`);

  readyClient.user.setPresence({
    activities: [{ name: "/pay /balance /link | ArcPay" }],
    status: "online",
  });

  // Test DB connection
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("✅ Database connected");
  } catch (err) {
    console.error("⚠️  Database error:", err);
  }

  // Start webhook + link-code API server
  const app = express();
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", bot: readyClient.user.tag });
  });

  // Link code verification — called by your web app
  app.post("/api/verify-link-code", async (req, res) => {
    try {
      const { code, walletId, walletAddress, email } = req.body;
      if (!code || !walletId || !walletAddress) {
        return res.status(400).json({ error: "code, walletId, walletAddress required" });
      }

      const { consumeLinkCode, prisma: db } = await import("./utils/db");
      const discordId = await consumeLinkCode(code);

      let user = await db.user.findUnique({ where: { discordId } });
      if (user) {
        user = await db.user.update({ where: { discordId }, data: { circleWalletId: walletId, walletAddress, email } });
      } else {
        user = await db.user.create({ data: { discordId, circleWalletId: walletId, walletAddress, email } });
      }

      // DM the Discord user
      try {
        const discordUser = await readyClient.users.fetch(discordId);
        await discordUser.send({
          embeds: [{
            color: 0x14b897,
            title: "✅ Wallet Linked Successfully!",
            description: `Your ArcPay wallet is now connected!\n\n**Address:**\n\`${walletAddress}\`\n\nYou can now use \`/balance\`, \`/pay\`, and \`/address\` in Discord!`,
            footer: { text: "ArcPay Bot · Arc Testnet" },
            timestamp: new Date().toISOString(),
          }]
        });
      } catch { /* DMs disabled */ }

      res.json({ success: true, discordId, walletAddress });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // Circle webhook for payment notifications
  app.post("/webhooks/circle", async (req, res) => {
    try {
      res.status(200).json({ received: true });
      const event = req.body;
      const tx = event.transaction ?? event.transfer ?? {};
      const { txHash, destinationAddress, amounts, state } = tx;

      if (state !== "CONFIRMED" && state !== "COMPLETE") return;
      const amount = amounts?.[0] ?? "0";

      const receiver = await prisma.user.findFirst({
        where: { walletAddress: { equals: destinationAddress, mode: "insensitive" } }
      });

      if (!receiver?.discordId) return;

      const discordUser = await readyClient.users.fetch(receiver.discordId);
      await discordUser.send({
        embeds: [{
          color: 0x14b897,
          title: "💸 Payment Received!",
          description: `You received **${parseFloat(amount).toFixed(2)} USDC** on Arc Testnet!`,
          fields: [
            { name: "💰 Amount", value: `${parseFloat(amount).toFixed(2)} USDC`, inline: true },
            { name: "🌐 Network", value: "Arc Testnet", inline: true },
            ...(txHash ? [{ name: "🔍 Transaction", value: `[View on CircleScan](https://5042002.testnet.circlescan.io/tx/${txHash})`, inline: false }] : [])
          ],
          footer: { text: "Use /balance to see your updated balance" },
          timestamp: new Date().toISOString(),
        }]
      });
    } catch (err) {
      console.error("[Webhook] Error:", err);
    }
  });

  const port = parseInt(process.env.WEBHOOK_PORT ?? "3001");
  app.listen(port, () => console.log(`🔔 Webhook server on port ${port}`));
});

// ── Interaction handler ───────────────────────────────────────────────────────
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const command = commands.get(interaction.commandName);
  if (!command) return;

  try {
    console.log(`[CMD] /${interaction.commandName} by ${interaction.user.tag}`);
    await command.execute(interaction);
  } catch (error) {
    console.error(`[CMD Error] /${interaction.commandName}:`, error);
    const msg = { content: "❌ Something went wrong. Please try again.", ephemeral: true };
    try {
      if (interaction.replied || interaction.deferred) await interaction.followUp(msg);
      else await interaction.reply(msg);
    } catch {}
  }
});

// ── Error handling ────────────────────────────────────────────────────────────
client.on(Events.Error, (err) => console.error("[Discord]", err));
process.on("unhandledRejection", (err) => console.error("[Unhandled]", err));
process.on("SIGTERM", async () => {
  await prisma.$disconnect();
  client.destroy();
  process.exit(0);
});

// ── Launch ────────────────────────────────────────────────────────────────────
console.log("🚀 Starting ArcPay Discord Bot...");
client.login(process.env.DISCORD_TOKEN);