import cookieParser from 'cookie-parser'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import swaggerUi from 'swagger-ui-express'
import { authenticate, csrfGuard } from './common/auth.js'
import { errorHandler, notFound } from './common/errors.js'
import { prisma } from './common/prisma.js'
import { config } from './config.js'
import { attendanceRouter } from './modules/attendance.js'
import { authRouter } from './modules/auth.js'
import { committeesRouter } from './modules/committees.js'
import { eventsRouter } from './modules/events.js'
import { notificationsRouter } from './modules/notifications.js'
import { referentialRouter } from './modules/referential.js'
import { registrationsRouter } from './modules/registrations.js'
import { submissionsRouter } from './modules/submissions.js'
import { filesRouter } from './modules/files.js'
import { bonusRouter } from './modules/bonus.js'
import { dashboardRouter } from './modules/dashboard.js'
import { openApiDocument } from './openapi.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }))
  // CORS restreint (le frontend passe normalement par le proxy Next.js, même origine)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.get('origin')
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-R6-Client, X-Registration-Token, Authorization')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
    }
    if (req.method === 'OPTIONS') return res.status(204).end()
    next()
  })
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())

  app.get('/api/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok', time: new Date().toISOString() })
  })
  const doc = openApiDocument()
  app.get('/api/openapi.json', (_req, res) => res.json(doc))
  // Vercel Cron : tâches planifiées (rappels, attestations après clôture, paiements expirés).
  // Vercel envoie « Authorization: Bearer <CRON_SECRET> » ; sans CRON_SECRET la route n'existe pas.
  app.get('/api/internal/cron', async (req, res, next) => {
    if (!config.cronSecret || req.get('authorization') !== `Bearer ${config.cronSecret}`) return next()
    try {
      const { runScheduledTasks } = await import('./scheduler.js')
      res.json(await runScheduledTasks())
    } catch (err) {
      next(err)
    }
  })
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(doc, { customSiteTitle: 'API R6 — Manifestations scientifiques' }))

  const api = express.Router()
  api.use(authenticate, csrfGuard)
  for (const r of [authRouter, referentialRouter, eventsRouter, committeesRouter, submissionsRouter, registrationsRouter, attendanceRouter, notificationsRouter, bonusRouter, dashboardRouter, filesRouter]) {
    api.use(r)
  }
  api.use((_req, _res, next) => next(notFound('Route API inconnue.')))
  app.use('/api', api)
  app.use(errorHandler)
  return app
}
