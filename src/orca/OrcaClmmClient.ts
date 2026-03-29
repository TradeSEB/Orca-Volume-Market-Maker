import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction
} from "@solana/web3.js";
import {
  ORCA_WHIRLPOOL_PROGRAM_ID,
  PDAUtil,
  PriceMath,
  WhirlpoolContext,
  buildWhirlpoolClient,
  swapQuoteByInputToken,
  type WhirlpoolClient,
  type Whirlpool
} from "@orca-so/whirlpools-sdk";
import { Percentage } from "@orca-so/common-sdk";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import BN from "bn.js";
import { Decimal } from "decimal.js";
import { logger } from "../logger.js";
import type { AppConfig } from "../config.js";
import { getConfiguredPositionAddresses } from "../config.js";
import { loadKeypair } from "../wallet.js";

export type SwapSide = "buy" | "sell";

class KeypairWalletAdapter {
  constructor(private readonly keypair: Keypair) {}

  get publicKey(): PublicKey {
    return this.keypair.publicKey;
  }

  async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
    if (tx instanceof VersionedTransaction) {
      tx.sign([this.keypair]);
      return tx;
    }

    tx.partialSign(this.keypair);
    return tx;
  }

  async signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> {
    return Promise.all(txs.map((tx) => this.signTransaction(tx)));
  }
}

export class OrcaClmmClient {
  readonly connection: Connection;
  readonly wallet: Keypair;
  readonly whirlpoolAddress: PublicKey;
  readonly baseMint: PublicKey;
  readonly quoteMint: PublicKey;

  private constructor(
    readonly config: AppConfig,
    connection: Connection,
    wallet: Keypair,
    private readonly whirlpoolClient: WhirlpoolClient,
    whirlpoolAddress: PublicKey,
    baseMint: PublicKey,
    quoteMint: PublicKey
  ) {
    this.connection = connection;
    this.wallet = wallet;
    this.whirlpoolAddress = whirlpoolAddress;
    this.baseMint = baseMint;
    this.quoteMint = quoteMint;
  }

  static async create(config: AppConfig): Promise<OrcaClmmClient> {
    const connection = new Connection(config.SOLANA_RPC_URL, config.SOLANA_COMMITMENT);
    const wallet = loadKeypair(config);

    const adapter = new KeypairWalletAdapter(wallet);
    const ctx = WhirlpoolContext.from(connection, adapter, ORCA_WHIRLPOOL_PROGRAM_ID);
    const whirlpoolClient = buildWhirlpoolClient(ctx);

    return new OrcaClmmClient(
      config,
      connection,
      wallet,
      whirlpoolClient,
      new PublicKey(config.CLMM_WHIRLPOOL_ADDRESS),
      new PublicKey(config.BASE_MINT_ADDRESS),
      new PublicKey(config.QUOTE_MINT_ADDRESS)
    );
  }

  async getWhirlpool(): Promise<Whirlpool> {
    return this.whirlpoolClient.getPool(this.whirlpoolAddress);
  }

  async getPoolPrice(): Promise<number> {
    const whirlpool = await this.getWhirlpool();
    const data = whirlpool.getData();
    const baseDecimals = whirlpool.getTokenAInfo().decimals;
    const quoteDecimals = whirlpool.getTokenBInfo().decimals;
    return PriceMath.sqrtPriceX64ToPrice(data.sqrtPrice, baseDecimals, quoteDecimals).toNumber();
  }

  async executeSwap(side: SwapSide, quoteNotional: number): Promise<string> {
    const whirlpool = await this.getWhirlpool();
    const slippage = Percentage.fromFraction(this.config.MAX_SLIPPAGE_BPS, 10_000);

    const quoteDecimals = whirlpool.getTokenBInfo().decimals;
    const amountIn = new BN(Math.max(1, Math.floor(quoteNotional * 10 ** quoteDecimals)));
    const inputMint = side === "buy" ? this.quoteMint : this.baseMint;

    const quote = await swapQuoteByInputToken(
      whirlpool,
      inputMint,
      amountIn,
      slippage,
      ORCA_WHIRLPOOL_PROGRAM_ID,
      this.whirlpoolClient.getFetcher()
    );

    const tx = await whirlpool.swap(quote, this.wallet.publicKey);
    const signature = await tx.buildAndExecute();
    logger.info({ side, quoteNotional, signature }, "Executed CLMM swap");
    return signature;
  }

  async gather(): Promise<string[]> {
    const configured = getConfiguredPositionAddresses(this.config.CLMM_POSITION_ADDRESSES);
    if (configured.length === 0) {
      logger.debug("No CLMM position addresses configured for gather");
      return [];
    }

    const positions = await this.whirlpoolClient.getPositions(configured);
    const signatures: string[] = [];

    for (const value of Object.values(positions)) {
      if (!value) continue;
      const data = value.getData();
      if (!data.whirlpool.equals(this.whirlpoolAddress)) continue;

      const collectFeesTx = await value.collectFees();
      signatures.push(await collectFeesTx.buildAndExecute());

      const rewardTxs = await value.collectRewards();
      for (const tx of rewardTxs) {
        signatures.push(await tx.buildAndExecute());
      }
    }

    if (signatures.length > 0) {
      logger.info({ signatures }, "Gathered fees/rewards from configured CLMM positions");
    }

    return signatures;
  }

  async rebalanceInventory(targetBaseInventory: number): Promise<string | null> {
    const currentBase = await this.getBaseInventoryApprox();
    const delta = targetBaseInventory - currentBase;

    if (Math.abs(delta) < 1) return null;

    const side: SwapSide = delta > 0 ? "buy" : "sell";
    const notional = Math.min(Math.abs(delta), this.config.SELL_NOTIONAL_QUOTE);
    return this.executeSwap(side, notional);
  }

  async getBaseInventoryApprox(): Promise<number> {
    const ata = getAssociatedTokenAddressSync(this.baseMint, this.wallet.publicKey);
    const balance = await this.connection.getTokenAccountBalance(ata).catch(() => null);
    if (!balance) return 0;
    return Number(balance.value.uiAmount ?? 0);
  }

  static async createWhirlpoolForNewToken(
    config: AppConfig,
    tokenMint: PublicKey,
    quoteMint: PublicKey
  ): Promise<PublicKey> {
    const connection = new Connection(config.SOLANA_RPC_URL, config.SOLANA_COMMITMENT);
    const wallet = loadKeypair(config);
    const adapter = new KeypairWalletAdapter(wallet);

    const ctx = WhirlpoolContext.from(connection, adapter, ORCA_WHIRLPOOL_PROGRAM_ID);
    const client = buildWhirlpoolClient(ctx);

    const whirlpoolsConfig = new PublicKey(config.ORCA_WHIRLPOOLS_CONFIG);
    const initialTick = PriceMath.priceToTickIndex(
      new Decimal(config.INITIAL_PRICE),
      config.NEW_TOKEN_DECIMALS,
      6
    );

    const pool = await client.createPool(
      whirlpoolsConfig,
      tokenMint,
      quoteMint,
      config.POOL_TICK_SPACING,
      initialTick,
      wallet.publicKey
    );

    await pool.tx.buildAndExecute();

    const whirlpoolPda = PDAUtil.getWhirlpool(
      ORCA_WHIRLPOOL_PROGRAM_ID,
      whirlpoolsConfig,
      tokenMint,
      quoteMint,
      config.POOL_TICK_SPACING
    );

    logger.info({ whirlpool: whirlpoolPda.publicKey.toBase58() }, "Created Orca CLMM whirlpool");
    return whirlpoolPda.publicKey;
  }
}

