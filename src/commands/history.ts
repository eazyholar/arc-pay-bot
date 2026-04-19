import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getUserByDiscordId, prisma } from "../utils/db";
import { formatUsdc, getExplorerTxUrl } from "../utils/circle";

export const data = new SlashCommandBuilder()
  .setName("history")
  .setDescription("View your recent USDC transactions");

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });
  const user = await getUserByDiscordId(interaction.user.id);

  if (!user?.circleWalletId) return interaction.editReply({ content: "❌ No wallet linked. Use `/link` first." });

  const transactions = await prisma.transaction.findMany({
    where: { OR: [{ senderId: user.id }, { receiverId: user.id }] },
    include: { sender: { select: { discordUsername: true } }, receiver: { select: { discordUsername: true } } },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  if (!transactions.length) return interaction.editReply({ embeds: [new EmbedBuilder().setColor(0x14b897).setTitle("📋 No Transactions Yet").setDescription("Use `/pay @user amount` to send your first payment!")] });

  const lines = transactions.map((tx: any) => {
    const isSent = tx.senderId === user.id;
    const who = isSent ? tx.receiver?.discordUsername ?? "Unknown" : tx.sender?.discordUsername ?? "Unknown";
    const status = tx.status === "CONFIRMED" ? "✅" : tx.status === "FAILED" ? "❌" : "⏳";
    const sign = isSent ? "−" : "+";
    const link = tx.txHash ? ` · [View](${getExplorerTxUrl(tx.txHash)})` : "";
    return `${status} ${isSent ? "📤 Sent" : "📥 Received"} **${sign}${formatUsdc(parseFloat(tx.amount))} USDC** ${isSent ? "to" : "from"} \`${who}\`${link}`;
  });

  await interaction.editReply({ embeds: [new EmbedBuilder().setColor(0x14b897).setTitle("📋 Recent Transactions").setDescription(lines.join("\n\n")).setFooter({ text: "ArcPay Bot · Last 10 transactions" }).setTimestamp()] });
}