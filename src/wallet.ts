import fs from "node:fs";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";
import type { AppConfig } from "./config.js";

export function loadKeypair(config: AppConfig): Keypair {
  if (config.WALLET_PRIVATE_KEY_BASE58) {
    const bytes = bs58.decode(config.WALLET_PRIVATE_KEY_BASE58);
    return Keypair.fromSecretKey(bytes);
  }

  if (config.WALLET_KEYPAIR_PATH) {
    const raw = fs.readFileSync(config.WALLET_KEYPAIR_PATH, "utf8");
    const bytes = Uint8Array.from(JSON.parse(raw) as number[]);
    return Keypair.fromSecretKey(bytes);
  }

  throw new Error("No wallet secret configured");
}
