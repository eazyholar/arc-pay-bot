import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getUserByDiscordId, logTransaction, updateTransactionStatus } from "../utils/db";
import { getUsdcBalance, sendUsdc, waitForConfirmation, formatUsdc, getExplorerTxUrl } from "../utils/circle";

export const data = new SlashCommandBuilder()
  .setName("pay")
  .setDescription("Send USDC to another Discord user")
  .addUserOption(o => o.setName("user").setDescription("Who to pay").setRequired(true))
  .addNumberOption(o => o.setName("amount").setDescription("Amount of USDC").setRequired(true).setMinValue(0.000001))
  .addStringOption(o => o.setName("note").setDescription("Optional note").setRequired(false));

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  const senderId = interaction.user.id;
  const recipientUser = interaction.options.getUser("user", true);
  const amount = interaction.options.getNumber("amount", true);
  const note = interaction.options.getString("note");

  if (recipientUser.id === senderId) return interaction.editReply({ content: "❌ Can't pay yourself!" });
  if (recipientUser.bot) return interaction.editReply({ content: "❌ Can't pay a bot!" });

  try {
    const sender = await getUserByDiscordId(senderId);
    if (!sender?.circleWalletId) return interaction.editReply({ embeds: [new EmbedBuilder().setColor(0xff4444).setTitle("❌ No Wallet").setDescription("Use `/link` to connect your wallet first!")] });

    const recipient = await getUserByDiscordId(recipientUser.id);
    if (!recipient?.walletAddress) return interaction.editReply({ embeds: [new EmbedBuilder().setColor(0xff4444).setTitle("❌ Recipient Not Found").setDescription(`${recipientUser.displayName} hasn't linked their ArcPay wallet. Ask them to use \`/link\`!`)] });

    const balance = await getUsdcBalance(sender.walletAddress!);
    if (balance < amount) return interaction.editReply({ embeds: [new EmbedBuilder().setColor(0xff4444).setTitle("❌ Insufficient Balance").setDescription(`You have **${formatUsdc(balance)} USDC** but tried to send **${formatUsdc(amount)} USDC**.`)] });

    await interaction.editReply({ embeds: [new EmbedBuilder().setColor(0xf59e0b).setTitle("⏳ Sending...").setDescription(`Sending **${formatUsdc(amount)} USDC** to ${recipientUser}...`).addFields({ name: "From", value: `<@${senderId}>`, inline: true }, { name: "To", value: `<@${recipientUser.id}>`, inline: true }, { name: "Amount", value: `${formatUsdc(amount)} USDC`, inline: true })] });

    const transfer = await sendUsdc({ fromWalletId: sender.circleWalletId, toAddress: recipient.walletAddress, amountUsdc: amount.toFixed(6) });
    await logTransaction({ circleId: transfer.id, amount: amount.toFixed(6), senderId: sender.id, receiverId: recipient.id, source: "DISCORD_BOT" });

    let confirmed = transfer;
    try { confirmed = await waitForConfirmation(transfer.id); await updateTransactionStatus(transfer.id, "CONFIRMED", confirmed.txHash); } catch {}

    const successEmbed = new EmbedBuilder()
      .setColor(0x14b897).setTitle("✅ Payment Sent!")
      .setDescription(`**${formatUsdc(amount)} USDC** sent to ${recipientUser}!${note ? `\n\n💬 *"${note}"*` : ""}`)
      .addFields(
        { name: "👤 From", value: `<@${senderId}>`, inline: true },
        { name: "👤 To", value: `<@${recipientUser.id}>`, inline: true },
        { name: "💰 Amount", value: `${formatUsdc(amount)} USDC`, inline: true },
        ...(confirmed.txHash ? [{ name: "🔍 Transaction", value: `[View on CircleScan](${getExplorerTxUrl(confirmed.txHash)})`, inline: false }] : [])
      ).setTimestamp();

    await interaction.editReply({ embeds: [successEmbed] });

    try {
      await recipientUser.send({ embeds: [new EmbedBuilder().setColor(0x14b897).setTitle("💸 You Received USDC!").setDescription(`**${interaction.user.displayName}** sent you **${formatUsdc(amount)} USDC**!${note ? `\n\n💬 *"${note}"*` : ""}`).setFooter({ text: "Use /balance to see your updated balance" }).setTimestamp()] });
    } catch {}
  } catch (error: any) {
    await interaction.editReply({ embeds: [new EmbedBuilder().setColor(0xff4444).setTitle("❌ Payment Failed").setDescription(`${error.message}\n\nYour funds were not deducted.`)] });
  }
}