import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  port: Number(process.env.PORT || 3000),
  baseUrl: process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`,
  dbFile: process.env.DB_FILE || path.join(root, 'data', 'r6.db'),
  uploadDir: process.env.UPLOAD_DIR || path.join(root, 'data', 'uploads'),
  dashboardDist: path.resolve(root, '..', 'dashboard', 'dist'),
  publicDir: path.join(root, 'public'),
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  urlSecret: process.env.URL_SECRET || 'dev-url-secret-change-me',
  signedUrlTtl: 10 * 60, // secondes
  smtp: process.env.SMTP_HOST
    ? { host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 1025) }
    : null,
  mailFrom: process.env.MAIL_FROM || 'R6 Manifestations <no-reply@univ-demo.dz>',
  university: 'Université de démonstration',
};
