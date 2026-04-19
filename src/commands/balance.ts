import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getUserByDiscordId } from "../utils/db";
import { getUsdcBalance, formatUsdc, getExplorerAddressUrl } from "../utils/circle";

export const data = new SlashCommandBuilder()
  .setName("balance")
  .setDescription("Check your USDC balance on Arc Testnet");

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });
  const user = await getUserByDiscordId(interaction.user.id);

  if (!user?.walletAddress) {
    return interaction.editReply({ embeds: [new EmbedBuilder().setColor(0xff4444).setTitle("❌ No Wallet Linked").setDescription("Use `/link` to connect your ArcPay wallet first!")] });
  }

  try {
    const balance = await getUsdcBalance(user.walletAddress);
    await interaction.editReply({
      embeds: [new EmbedBuilder()
        .setColor(0x14b897)
        .setTitle("💰 Your USDC Balance")
        .setDescription(`**${formatUsdc(balance)} USDC**\n≈ $${formatUsdc(balance)} USD`)
        .addFields(
          { name: "🌐 Network", value: "Arc Testnet (Chain 5042002)", inline: true },
          { name: "⚡ Gas Token", value: "USDC (no ETH needed!)", inline: true },
          { name: "📍 Address", value: `[\`${user.walletAddress.slice(0,6)}...${user.walletAddress.slice(-4)}\`](${getExplorerAddressUrl(user.walletAddress)})`, inline: true }
        )
        .setFooter({ text: "ArcPay Bot · Powered by Circle" })
        .setTimestamp()]
    });
  } catch (error: any) {
    await interaction.editReply({ content: `❌ Failed to fetch balance: ${error.message}` });
  }
}