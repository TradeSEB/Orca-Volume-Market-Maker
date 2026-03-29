# Orca CLMM Volume + Market Making Bot

TypeScript Solana bot scaffold for Orca CLMM that supports:

- New token mint + CLMM pool bootstrap script.
- Automated buy/sell loops with independent speed and amount.
- Equal buy/sell cadence for pure volume behavior.
- Unequal buy/sell cadence for inventory-skewed market-making behavior.
- Gather routine to collect CLMM fees/rewards and optional post-gather rebalance.

## Important

Use this only on assets and markets you are authorized to operate. Do not use this bot for deceptive trading or market manipulation.

## Features

- **CLMM execution:** swap against a configured Whirlpool.
- **Configurable cadence:** `BUY_INTERVAL_MS` and `SELL_INTERVAL_MS` are separate.
- **Configurable sizing:** `BUY_NOTIONAL_QUOTE` and `SELL_NOTIONAL_QUOTE` are separate.
- **Gather mode:** periodic `collectFees` / `collectRewards` on owned positions in target Whirlpool.
- **Inventory control:** target + max absolute inventory guard rails.

## Project Structure

- `src/index.ts` - bot entrypoint.
- `src/bot/VolumeMarketMakerBot.ts` - buy/sell/gather loops.
- `src/orca/OrcaClmmClient.ts` - Orca CLMM interaction layer.
- `src/scripts/create-token-and-pool.ts` - bootstrap new SPL token + Whirlpool.
- `src/config.ts` - env validation.

## Prerequisites

- Node.js 20+
- Funded Solana wallet (SOL for fees + token balances)
- RPC endpoint with enough throughput for your loop settings

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create env file:

```bash
copy .env.example .env
```

3. Fill `.env`:

- wallet secret (`WALLET_PRIVATE_KEY_BASE58` or `WALLET_KEYPAIR_PATH`)
- `QUOTE_MINT_ADDRESS`
- optional bootstrap params for token/pool creation

4. Create token + pool (optional bootstrap):

```bash
npm run create:pool
```

After bootstrap, set:

- `BASE_MINT_ADDRESS`
- `CLMM_WHIRLPOOL_ADDRESS`

5. Run bot:

```bash
npm run dev
```

## Strategy Controls

- **Volume-like mode:** set equal speed/size.
  - `BUY_INTERVAL_MS == SELL_INTERVAL_MS`
  - `BUY_NOTIONAL_QUOTE == SELL_NOTIONAL_QUOTE`

- **MM skew mode:** bias one side to skew inventory and pressure direction.
  - faster/larger buy than sell: inventory trends long
  - faster/larger sell than buy: inventory trends short

Use `TARGET_BASE_INVENTORY` and `MAX_BASE_INVENTORY_ABS` to bound risk.

## Gather Function

When `GATHER_ENABLED=true`, bot will periodically:

1. Find wallet positions in target Whirlpool.
2. Collect fees.
3. Attempt reward collection.
4. Optionally run inventory rebalance.

Configure with:

- `GATHER_INTERVAL_MS`
- `AUTO_REBALANCE_AFTER_GATHER`

## Production Notes

- Replace placeholder inventory approximation with ATA balance queries.
- Add Jito / priority fee support for reliable fills.
- Add persistent metrics and alerting.
- Add dry-run mode and backtesting harness before mainnet.
- Validate Orca SDK versions and account addresses per network.

## 📞 Support

- telegram: https://t.me/trade_SEB
- twitter:  https://x.com/TradeSEB_
