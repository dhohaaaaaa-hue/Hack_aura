import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import swaggerUi from 'swagger-ui-express';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { authenticate } from './auth.js';
import authRoutes from './routes/auth.js';
import eventRoutes from './routes/events.js';
import submissionRoutes from './routes/submissions.js';
import registrationRoutes from './routes/registrations.js';
import { api as miscApi, files, docs } from './routes/misc.js';
import { gateway, mockApi } from './routes/mocks.js';
import site from './site/routes.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  app.use(authenticate);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  // API REST (documentée : /api/docs)
  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api', registrationRoutes);
  app.use('/api', submissionRoutes);
  app.use('/api', miscApi);
  app.use('/api/mock', mockApi);
  const spec = YAML.parse(fs.readFileSync(path.join(here, '..', 'openapi.yaml'), 'utf8'));
  app.get('/api/openapi.json', (_req, res) => res.json(spec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'API R6' }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route inconnue' }));

  // Fichiers et documents
  app.use('/files', files);
  app.use('/docs', docs);
  app.use('/mock', gateway);
  app.use('/assets', express.static(path.join(here, '..', 'public'), { maxAge: '1h' }));

  // Tableau de bord (application séparée, React) — servi sous /dashboard
  const dist = config.dashboardDist;
  app.use('/dashboard', express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^\/dashboard(\/.*)?$/, (_req, res) => {
    const index = path.join(dist, 'index.html');
    if (fs.existsSync(index)) res.sendFile(index);
    else res.status(503).send('Tableau de bord non construit : exécutez « npm run build » à la racine.');
  });

  // Site public
  app.use('/', site);

  app.use((err, _req, res, _next) => {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Fichier trop volumineux (10 Mo maximum)' });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Erreur interne' : err.message });
  });
  return app;
}
