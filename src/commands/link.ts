import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } from "discord.js";
import { getUserByDiscordId, createLinkCode } from "../utils/db";

export const data = new SlashCommandBuilder()
  .setName("link")
  .setDescription("Link your Discord account to your ArcPay wallet");

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });
  const discordId = interaction.user.id;
  const discordUsername = interaction.user.username;

  try {
    const existingUser = await getUserByDiscordId(discordId);
    if (existingUser?.circleWalletId) {
      return interaction.editReply({
        embeds: [new EmbedBuilder()
          .setColor(0x14b897)
          .setTitle("✅ Already Linked")
          .setDescription(`Your Discord is already connected!\n\n**Address:** \`${existingUser.walletAddress}\`\n\nUse \`/balance\` to check your USDC.`)
          .setFooter({ text: "ArcPay · Arc Testnet" })]
      });
    }

    const code = await createLinkCode(discordId);
    const webAppUrl = process.env.WEB_APP_URL ?? "https://your-arc-pay.vercel.app";
    const deepLink = `${webAppUrl}/link?code=${code}&discord=${encodeURIComponent(discordUsername)}`;

    const embed = new EmbedBuilder()
      .setColor(0x14b897)
      .setTitle("🔗 Link Your ArcPay Wallet")
      .setDescription("Connect your Discord to your ArcPay wallet using one of these options:")
      .addFields(
        { name: "Option 1 — Click the Button", value: "Click below to open ArcPay and confirm automatically.", inline: false },
        { name: "Option 2 — Enter Code Manually", value: `Go to your ArcPay dashboard and enter:\n\n# \`${code}\`\n\n⏰ Expires in **10 minutes**`, inline: false },
        { name: "🔒 Security", value: "Never share this code with anyone.", inline: false }
      )
      .setFooter({ text: `Discord ID: ${discordId} · ArcPay Bot` })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setLabel("Open ArcPay & Link").setURL(deepLink).setStyle(ButtonStyle.Link).setEmoji("⚡")
    );

    await interaction.editReply({ embeds: [embed], components: [row] });
  } catch (error: any) {
    await interaction.editReply({ content: `❌ Error: ${error.message}` });
  }
}