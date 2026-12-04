import { createApp } from './app.js'
import { config } from './config.js'
import { startScheduler } from './scheduler.js'

createApp().listen(config.port, () => {
  console.log(`API R6 : http://localhost:${config.port}/api — documentation : http://localhost:${config.port}/api/docs`)
})

startScheduler()
