import { initDb } from './db.js';
import { config } from './config.js';
import { createApp } from './app.js';
import { startScheduler } from './scheduler.js';

initDb();
const app = createApp();
app.listen(config.port, () => {
  console.log(`R6 prêt sur ${config.baseUrl}`);
  console.log(`  Site public       ${config.baseUrl}/`);
  console.log(`  Tableau de bord   ${config.baseUrl}/dashboard/`);
  console.log(`  API (Swagger)     ${config.baseUrl}/api/docs`);
  startScheduler();
});
