import { createPublicKey, publicEncrypt, constants, randomUUID } from "crypto";
import axios from "axios";

const CIRCLE_API_BASE = "https://api.circle.com/v1/w3s";
const API_KEY = process.env.CIRCLE_API_KEY!;
const ENTITY_SECRET = process.env.CIRCLE_ENTITY_SECRET!;
const WALLET_SET_ID = process.env.CIRCLE_WALLET_SET_ID!;
const USDC_CONTRACT = process.env.USDC_CONTRACT_ADDRESS ?? "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const ARC_EXPLORER = process.env.ARC_EXPLORER_URL ?? "https://5042002.testnet.circlescan.io";

const circleApi = axios.create({
  baseURL: CIRCLE_API_BASE,
  headers: {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
  },
});

let _cachedPublicKey: string | null = null;

async function getCirclePublicKey(): Promise<string> {
  if (_cachedPublicKey) return _cachedPublicKey;
  const res = await circleApi.get("/config/entity/publicKey");
  _cachedPublicKey = res.data.data.publicKey;
  return _cachedPublicKey!;
}

export async function generateEntitySecretCiphertext(): Promise<string> {
  const publicKeyPem = await getCirclePublicKey();
  const pubKeyObj = createPublicKey(publicKeyPem);
  const secretBytes = Buffer.from(ENTITY_SECRET, "hex");
  const encrypted = publicEncrypt(
    { key: pubKeyObj, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    secretBytes
  );
  return encrypted.toString("base64");
}

export interface CircleWallet {
  id: string;
  address: string;
  blockchain: string;
  state: string;
}

export async function createWallet(userId: string): Promise<CircleWallet> {
  const ciphertext = await generateEntitySecretCiphertext();
  const res = await circleApi.post("/developer/wallets", {
    idempotencyKey: randomUUID(),
    entitySecretCiphertext: ciphertext,
    walletSetId: WALLET_SET_ID,
    blockchains: ["EVM"],
    count: 1,
    metadata: [{ name: `ArcPay-Discord-${userId}`, refId: userId }],
  });
  const wallet = res.data?.data?.wallets?.[0];
  if (!wallet) throw new Error("Circle wallet creation returned no wallet");
  return { id: wallet.id, address: wallet.address, blockchain: wallet.blockchain, state: wallet.state };
}

export async function getWallet(walletId: string): Promise<CircleWallet> {
  const res = await circleApi.get(`/wallets/${walletId}`);
  const w = res.data?.data?.wallet;
  if (!w) throw new Error(`Wallet ${walletId} not found`);
  return { id: w.id, address: w.address, blockchain: w.blockchain, state: w.state };
}

export async function getUsdcBalance(address: string): Promise<number> {
  const rpcUrl = process.env.ARC_RPC_URL ?? "https://5042002.rpc.thirdweb.com";
  const data = "0x70a08231" + address.slice(2).padStart(64, "0");
  const res = await axios.post(rpcUrl, {
    jsonrpc: "2.0", id: 1, method: "eth_call",
    params: [{ to: USDC_CONTRACT, data }, "latest"],
  });
  const raw = BigInt(res.data.result ?? "0x0");
  return Number(raw) / 1e6;
}

export async function getWalletBalance(walletId: string): Promise<number> {
  try {
    const res = await circleApi.get(`/wallets/${walletId}/balances`);
    const tokenBalances = res.data?.data?.tokenBalances ?? [];
    const usdc = tokenBalances.find((b: any) =>
      b.token?.symbol === "USDC" || b.token?.name?.toLowerCase().includes("usdc")
    );
    return usdc ? parseFloat(usdc.amount) : 0;
  } catch {
    return 0;
  }
}

export interface TransferResult {
  id: string;
  state: string;
  txHash?: string;
  explorerUrl?: string;
}

export async function sendUsdc(params: {
  fromWalletId: string;
  toAddress: string;
  amountUsdc: string;
}): Promise<TransferResult> {
  const ciphertext = await generateEntitySecretCiphertext();
  const res = await circleApi.post("/developer/transactions/transfer", {
    idempotencyKey: randomUUID(),
    entitySecretCiphertext: ciphertext,
    walletId: params.fromWalletId,
    tokenAddress: USDC_CONTRACT,
    destinationAddress: params.toAddress,
    amounts: [params.amountUsdc],
    fee: { type: "level", config: { feeLevel: "MEDIUM" } },
  });
  const tx = res.data?.data?.transaction;
  if (!tx) throw new Error("Transfer failed — no transaction returned");
  return {
    id: tx.id,
    state: tx.state,
    txHash: tx.txHash,
    explorerUrl: tx.txHash ? `${ARC_EXPLORER}/tx/${tx.txHash}` : undefined,
  };
}

export async function waitForConfirmation(
  txId: string,
  maxAttempts = 12
): Promise<TransferResult> {
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const res = await circleApi.get(`/transactions/${txId}`);
    const tx = res.data?.data?.transaction;
    if (tx?.state === "CONFIRMED" || tx?.state === "COMPLETE") {
      return {
        id: tx.id, state: "CONFIRMED", txHash: tx.txHash,
        explorerUrl: tx.txHash ? `${ARC_EXPLORER}/tx/${tx.txHash}` : undefined,
      };
    }
    if (tx?.state === "FAILED" || tx?.state === "CANCELLED") {
      throw new Error(`Transaction ${txId} failed: ${tx.state}`);
    }
  }
  throw new Error("Transaction confirmation timed out");
}

export function formatUsdc(amount: number): string {
  return amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
}

export function getExplorerAddressUrl(address: string): string {
  return `${ARC_EXPLORER}/address/${address}`;
}

export function getExplorerTxUrl(txHash: string): string {
  return `${ARC_EXPLORER}/tx/${txHash}`;
}