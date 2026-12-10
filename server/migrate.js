import { assertProductionReady, config } from './config.js';
import { createStore } from './db.js';

assertProductionReady();

if (!config.databaseUrl) {
  console.info('[muru] Nada a migrar sem DATABASE_URL.');
  process.exit(0);
}

const store = await createStore();
await store.migrate();
console.info('[muru] Migração concluída.');
process.exit(0);
