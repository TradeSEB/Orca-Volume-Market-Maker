import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z
  .object({
    SOLANA_RPC_URL: z.string().url(),
    SOLANA_COMMITMENT: z
      .enum(["processed", "confirmed", "finalized"])
      .default("confirmed"),

    WALLET_PRIVATE_KEY_BASE58: z.string().optional(),
    WALLET_KEYPAIR_PATH: z.string().optional(),

    CLMM_WHIRLPOOL_ADDRESS: z.string().min(32),
    BASE_MINT_ADDRESS: z.string().min(32),
    QUOTE_MINT_ADDRESS: z.string().min(32),
    ORCA_WHIRLPOOLS_CONFIG: z.string().min(32),
    CLMM_POSITION_ADDRESSES: z.string().optional(),

    BUY_ENABLED: z.coerce.boolean().default(true),
    SELL_ENABLED: z.coerce.boolean().default(true),
    BUY_INTERVAL_MS: z.coerce.number().int().positive().default(20_000),
    SELL_INTERVAL_MS: z.coerce.number().int().positive().default(20_000),
    BUY_NOTIONAL_QUOTE: z.coerce.number().positive().default(5),
    SELL_NOTIONAL_QUOTE: z.coerce.number().positive().default(5),
    MAX_SLIPPAGE_BPS: z.coerce.number().int().positive().default(100),
    PRICE_TICK_SPREAD_BPS: z.coerce.number().int().nonnegative().default(25),

    TARGET_BASE_INVENTORY: z.coerce.number().default(0),
    MAX_BASE_INVENTORY_ABS: z.coerce.number().positive().default(1_000_000),

    GATHER_ENABLED: z.coerce.boolean().default(true),
    GATHER_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
    AUTO_REBALANCE_AFTER_GATHER: z.coerce.boolean().default(true),

    NEW_TOKEN_DECIMALS: z.coerce.number().int().min(0).max(9).default(6),
    NEW_TOKEN_INITIAL_SUPPLY: z.coerce.number().positive().default(1_000_000_000),
    POOL_TICK_SPACING: z.coerce.number().int().positive().default(64),
    INITIAL_PRICE: z.coerce.number().positive().default(0.01)
  })
  .superRefine((value, ctx) => {
    if (!value.WALLET_PRIVATE_KEY_BASE58 && !value.WALLET_KEYPAIR_PATH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Provide either WALLET_PRIVATE_KEY_BASE58 or WALLET_KEYPAIR_PATH"
      });
    }
  });

export type AppConfig = z.infer<typeof envSchema>;

export const config: AppConfig = envSchema.parse(process.env);

export function getConfiguredPositionAddresses(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}
