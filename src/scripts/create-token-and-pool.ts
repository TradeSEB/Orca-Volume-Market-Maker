import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo
} from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { loadKeypair } from "../wallet.js";
import { OrcaClmmClient } from "../orca/OrcaClmmClient.js";

async function main(): Promise<void> {
  const wallet = loadKeypair(config);
  const connection = new Connection(config.SOLANA_RPC_URL, config.SOLANA_COMMITMENT);

  logger.info("Creating new SPL token mint for CLMM bootstrap");
  const newMint = await createMint(
    connection,
    wallet,
    wallet.publicKey,
    wallet.publicKey,
    config.NEW_TOKEN_DECIMALS
  );

  const tokenAccount = await getOrCreateAssociatedTokenAccount(
    connection,
    wallet,
    newMint,
    wallet.publicKey
  );

  await mintTo(
    connection,
    wallet,
    newMint,
    tokenAccount.address,
    wallet,
    config.NEW_TOKEN_INITIAL_SUPPLY
  );

  logger.info({ mint: newMint.toBase58() }, "New mint created and funded");

  const whirlpool = await OrcaClmmClient.createWhirlpoolForNewToken(
    config,
    newMint,
    new PublicKey(config.QUOTE_MINT_ADDRESS)
  );

  logger.info(
    {
      whirlpool: whirlpool.toBase58(),
      baseMint: newMint.toBase58(),
      quoteMint: config.QUOTE_MINT_ADDRESS
    },
    "Whirlpool created. Set BASE_MINT_ADDRESS + CLMM_WHIRLPOOL_ADDRESS in .env"
  );
}

main().catch((error) => {
  logger.error({ err: error }, "Failed creating token + pool");
  process.exit(1);
});
