import { createApp } from './app.js'
import { prisma } from './common/prisma.js'
import { config } from './config.js'
import { startScheduler } from './scheduler.js'

const app = createApp()
const server = app.listen(config.port, () => {
  console.log(`API R6 démarrée sur http://localhost:${config.port} — documentation : /api/docs`)
})
const timer = config.schedulerEnabled ? startScheduler() : null

async function shutdown() {
  if (timer) clearInterval(timer)
  server.close()
  await prisma.$disconnect()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
