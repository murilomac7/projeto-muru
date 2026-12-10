import { config } from './config.js';

export function startRetentionScheduler(store) {
  const run = async ({ dryRun = false } = {}) => {
    try {
      const result = await store.runRetentionCleanup({ dryRun });
      console.info('[muru][retention]', result);
      return result;
    } catch (error) {
      console.error('[muru][retention] falha', error.message);
      throw error;
    }
  };

  // Primeira passagem atrasada para não competir com o boot.
  setTimeout(() => {
    run().catch(() => {});
  }, 15_000);

  setInterval(() => {
    run().catch(() => {});
  }, config.cleanupIntervalMs);

  return { run };
}
