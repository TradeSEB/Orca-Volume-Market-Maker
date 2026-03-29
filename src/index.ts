import { config } from "./config.js";
import { logger } from "./logger.js";
import { OrcaClmmClient } from "./orca/OrcaClmmClient.js";
import { VolumeMarketMakerBot } from "./bot/VolumeMarketMakerBot.js";

async function main(): Promise<void> {
  const client = await OrcaClmmClient.create(config);
  const bot = new VolumeMarketMakerBot(client, config);

  await bot.start();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down bot");
    await bot.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error) => {
  logger.error({ err: error }, "Fatal bot error");
  process.exit(1);
});
