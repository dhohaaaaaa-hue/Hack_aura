import { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi'
import { registry } from './common/http.js'
import { config } from './config.js'

export function openApiDocument() {
  const generator = new OpenApiGeneratorV3(registry.definitions)
  return generator.generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'R6 — Manifestations scientifiques · API',
      version: '1.0.0',
      description:
        'API REST de la plateforme de gestion des manifestations scientifiques (Université Badji Mokhtar – Annaba).\n\n' +
        'Authentification : `POST /api/auth/login` dépose un cookie httpOnly `r6_session`. Les requêtes modifiantes doivent porter l’en-tête `X-R6-Client: web` (protection CSRF).\n\n' +
        'Format d’erreur : `{ "error": { "code", "message", "details?" } }`. Les listes paginées renvoient `{ items, total, page, pageSize, pages }`.\n\n' +
        '**Intégrations simulées** (clairement identifiées) : passerelle de paiement SATIM/CIB/Edahabia, dépôt BIB, dépôt ASJP/CERIST.',
    },
    servers: [{ url: config.isProd ? '/' : `http://localhost:${config.port}` }],
  })
}
