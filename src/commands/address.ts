import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, AttachmentBuilder } from "discord.js";
import { getUserByDiscordId } from "../utils/db";
import { getExplorerAddressUrl } from "../utils/circle";
import { generateQRCodeBuffer } from "../utils/qrcode";

export const data = new SlashCommandBuilder()
  .setName("address")
  .setDescription("Get your Arc Testnet USDC deposit address and QR code");

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });
  const user = await getUserByDiscordId(interaction.user.id);

  if (!user?.walletAddress) {
    return interaction.editReply({ content: "❌ No wallet linked. Use `/link` first." });
  }

  try {
    const qrBuffer = await generateQRCodeBuffer(user.walletAddress);
    const attachment = new AttachmentBuilder(qrBuffer, { name: "wallet-qr.png" });

    await interaction.editReply({
      embeds: [new EmbedBuilder()
        .setColor(0x14b897)
        .setTitle("📱 Your ArcPay Deposit Address")
        .setDescription("Send **USDC** to this address on **Arc Testnet** only!")
        .addFields(
          { name: "📍 Address", value: `\`\`\`${user.walletAddress}\`\`\``, inline: false },
          { name: "🌐 Network", value: "Arc Testnet · Chain 5042002", inline: true },
          { name: "💰 Token", value: "USDC only", inline: true },
          { name: "🔍 Explorer", value: `[View on CircleScan](${getExplorerAddressUrl(user.walletAddress)})`, inline: true },
          { name: "🚰 Need Testnet USDC?", value: "[faucet.circle.com](https://faucet.circle.com)", inline: false }
        )
        .setImage("attachment://wallet-qr.png")
        .setFooter({ text: "ArcPay Bot · Arc Testnet" })
        .setTimestamp()],
      files: [attachment]
    });
  } catch (error: any) {
    await interaction.editReply({ content: `❌ Error: ${error.message}` });
  }
}