import cookieParser from 'cookie-parser'
import express, { Router } from 'express'
import helmet from 'helmet'
import swaggerUi from 'swagger-ui-express'
import { prisma } from './db.js'
import { authenticate, csrfGuard } from './lib/auth.js'
import { errorHandler, notFound } from './lib/errors.js'
import { openApiDocument } from './lib/http.js'
import { authRouter } from './modules/auth.js'
import { referentialRouter } from './modules/referential.js'
import { eventsRouter } from './modules/events.js'
import { committeeRouter } from './modules/committee.js'
import { publicRouter } from './modules/public.js'
import { submissionsRouter } from './modules/submissions.js'
import { reviewsRouter } from './modules/reviews.js'
import { filesRouter } from './modules/files.js'
import { registrationsRouter } from './modules/registrations.js'
import { gatewayRouter } from './modules/gateway.js'
import { documentsRouter } from './modules/documents.js'
import { attendanceRouter } from './modules/attendance.js'
import { dashboardRouter } from './modules/dashboard.js'
import { postEventRouter } from './modules/postevent.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use(helmet({ contentSecurityPolicy: false }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  app.get('/api/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok' })
  })
  const doc = openApiDocument()
  app.get('/api/openapi.json', (_req, res) => res.json(doc))
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(doc, { customSiteTitle: 'API R6' }))

  const api = Router()
  api.use(authenticate, csrfGuard)
  for (const r of [authRouter, referentialRouter, eventsRouter, committeeRouter, publicRouter, submissionsRouter, reviewsRouter, filesRouter, registrationsRouter, gatewayRouter, documentsRouter, attendanceRouter, dashboardRouter, postEventRouter]) api.use(r)
  api.use((_req, _res, next) => next(notFound('Route inconnue.')))
  app.use('/api', api)
  app.use(errorHandler)
  return app
}
