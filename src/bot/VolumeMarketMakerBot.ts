import { setTimeout as wait } from "node:timers/promises";
import type { AppConfig } from "../config.js";
import { logger } from "../logger.js";
import { OrcaClmmClient } from "../orca/OrcaClmmClient.js";

export class VolumeMarketMakerBot {
  private running = false;

  constructor(
    private readonly client: OrcaClmmClient,
    private readonly config: AppConfig
  ) {}

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    logger.info(
      {
        buyEnabled: this.config.BUY_ENABLED,
        sellEnabled: this.config.SELL_ENABLED,
        buyIntervalMs: this.config.BUY_INTERVAL_MS,
        sellIntervalMs: this.config.SELL_INTERVAL_MS,
        buyNotional: this.config.BUY_NOTIONAL_QUOTE,
        sellNotional: this.config.SELL_NOTIONAL_QUOTE
      },
      "Starting Orca CLMM volume/MM bot"
    );

    void this.runBuyLoop();
    void this.runSellLoop();

    if (this.config.GATHER_ENABLED) {
      void this.runGatherLoop();
    }
  }

  async stop(): Promise<void> {
    this.running = false;
  }

  private async runBuyLoop(): Promise<void> {
    while (this.running) {
      try {
        if (this.config.BUY_ENABLED) {
          await this.guardInventoryForBuy();
          await this.client.executeSwap("buy", this.config.BUY_NOTIONAL_QUOTE);
        }
      } catch (error) {
        logger.error({ err: error }, "Buy loop error");
      }

      await wait(this.config.BUY_INTERVAL_MS);
    }
  }

  private async runSellLoop(): Promise<void> {
    while (this.running) {
      try {
        if (this.config.SELL_ENABLED) {
          await this.guardInventoryForSell();
          await this.client.executeSwap("sell", this.config.SELL_NOTIONAL_QUOTE);
        }
      } catch (error) {
        logger.error({ err: error }, "Sell loop error");
      }

      await wait(this.config.SELL_INTERVAL_MS);
    }
  }

  private async runGatherLoop(): Promise<void> {
    while (this.running) {
      try {
        const signatures = await this.client.gather();

        if (this.config.AUTO_REBALANCE_AFTER_GATHER) {
          const rebalanceSig = await this.client.rebalanceInventory(
            this.config.TARGET_BASE_INVENTORY
          );

          if (rebalanceSig) {
            logger.info({ rebalanceSig }, "Rebalanced inventory after gather");
          }
        }

        if (signatures.length === 0) {
          logger.debug("Gather loop ran with no claimable fees/rewards");
        }
      } catch (error) {
        logger.error({ err: error }, "Gather loop error");
      }

      await wait(this.config.GATHER_INTERVAL_MS);
    }
  }

  private async guardInventoryForBuy(): Promise<void> {
    const base = await this.client.getBaseInventoryApprox();
    if (Math.abs(base) > this.config.MAX_BASE_INVENTORY_ABS) {
      throw new Error(
        `Inventory guard hit before buy: |${base}| > ${this.config.MAX_BASE_INVENTORY_ABS}`
      );
    }
  }

  private async guardInventoryForSell(): Promise<void> {
    const base = await this.client.getBaseInventoryApprox();
    if (Math.abs(base) > this.config.MAX_BASE_INVENTORY_ABS) {
      throw new Error(
        `Inventory guard hit before sell: |${base}| > ${this.config.MAX_BASE_INVENTORY_ABS}`
      );
    }
  }
}
