import { PrismaClient } from "@prisma/client";

declare global {
  var __prisma: PrismaClient | undefined;
}

export const prisma = global.__prisma ?? new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
});

if (process.env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}

// ── User helpers ──────────────────────────────────────────────────────────────

export async function getUserByDiscordId(discordId: string) {
  return prisma.user.findUnique({ where: { discordId } });
}

export async function getUserByWalletId(walletId: string) {
  return prisma.user.findUnique({ where: { circleWalletId: walletId } });
}

export async function linkDiscordToUser(params: {
  userId: string;
  discordId: string;
  discordUsername: string;
}) {
  return prisma.user.update({
    where: { id: params.userId },
    data: {
      discordId: params.discordId,
      discordUsername: params.discordUsername,
      discordLinkedAt: new Date(),
    },
  });
}

export async function createUserWithDiscord(params: {
  discordId: string;
  discordUsername: string;
  circleWalletId: string;
  walletAddress: string;
}) {
  return prisma.user.create({
    data: {
      discordId: params.discordId,
      discordUsername: params.discordUsername,
      circleWalletId: params.circleWalletId,
      walletAddress: params.walletAddress,
      discordLinkedAt: new Date(),
    },
  });
}

// ── Link code helpers ─────────────────────────────────────────────────────────

export async function createLinkCode(discordId: string): Promise<string> {
  // Invalidate old codes
  await prisma.linkCode.updateMany({
    where: { discordId, used: false },
    data: { used: true },
  });

  // Generate ARC-XXXX code
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const code = "ARC-" + Array.from({ length: 4 }, () =>
    chars[Math.floor(Math.random() * chars.length)]
  ).join("");

  await prisma.linkCode.create({
    data: {
      code,
      discordId,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
    },
  });

  return code;
}

export async function consumeLinkCode(code: string): Promise<string> {
  const linkCode = await prisma.linkCode.findUnique({ where: { code } });

  if (!linkCode) throw new Error("Invalid link code");
  if (linkCode.used) throw new Error("This code has already been used");
  if (linkCode.expiresAt < new Date()) throw new Error("This code has expired");

  await prisma.linkCode.update({ where: { code }, data: { used: true } });

  return linkCode.discordId;
}

// ── Transaction helpers ───────────────────────────────────────────────────────

export async function logTransaction(params: {
  circleId?: string;
  txHash?: string;
  amount: string;
  senderId?: string;
  receiverId?: string;
  source?: "WEB_APP" | "DISCORD_BOT" | "WEBHOOK";
}) {
  return prisma.transaction.create({
    data: {
      circleId: params.circleId,
      txHash: params.txHash,
      amount: params.amount,
      senderId: params.senderId,
      receiverId: params.receiverId,
      source: params.source ?? "DISCORD_BOT",
    },
  });
}

export async function updateTransactionStatus(
  circleId: string,
  status: "PENDING" | "CONFIRMED" | "FAILED",
  txHash?: string
) {
  return prisma.transaction.updateMany({
    where: { circleId },
    data: { status, txHash },
  });
}