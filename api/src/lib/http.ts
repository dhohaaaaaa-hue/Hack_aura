import { extendZodWithOpenApi, OpenAPIRegistry, OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi'
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express'
import { z, type ZodType } from 'zod'
import type { CurrentUser } from './auth.js'
import { unauthorized } from './errors.js'

extendZodWithOpenApi(z)

/** Registre OpenAPI alimenté par chaque route déclarée avec `route()` : la documentation suit le code. */
export const registry = new OpenAPIRegistry()
registry.registerComponent('securitySchemes', 'session', { type: 'apiKey', in: 'cookie', name: 'r6_session' })

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'
type Infer<T> = T extends ZodType ? z.infer<T> : undefined

export interface Ctx<B, Q, A> {
  req: Request
  res: Response
  body: B
  query: Q
  params: Record<string, string>
  user: A
}

interface Opts<B extends ZodType | undefined, Q extends ZodType | undefined> {
  method: Method
  path: string
  tag: string
  summary: string
  description?: string
  auth: boolean
  body?: B
  query?: Q
  multipart?: boolean
  pre?: RequestHandler[]
  status?: number
  produces?: 'json' | 'pdf' | 'csv'
}

export function route<B extends ZodType | undefined = undefined, Q extends ZodType | undefined = undefined>(
  router: Router,
  opts: Opts<B, Q> & { auth: true },
  handler: (ctx: Ctx<Infer<B>, Infer<Q>, CurrentUser>) => Promise<unknown>,
): void
export function route<B extends ZodType | undefined = undefined, Q extends ZodType | undefined = undefined>(
  router: Router,
  opts: Opts<B, Q> & { auth: false },
  handler: (ctx: Ctx<Infer<B>, Infer<Q>, CurrentUser | null>) => Promise<unknown>,
): void
export function route(
  router: Router,
  opts: Opts<ZodType | undefined, ZodType | undefined>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (ctx: any) => Promise<unknown>,
) {
  const params = [...opts.path.matchAll(/:(\w+)/g)].map((m) => m[1])
  const content =
    opts.produces === 'pdf'
      ? { 'application/pdf': { schema: { type: 'string' as const, format: 'binary' } } }
      : opts.produces === 'csv'
        ? { 'text/csv': { schema: { type: 'string' as const } } }
        : { 'application/json': { schema: { type: 'object' as const } } }
  registry.registerPath({
    method: opts.method,
    path: '/api' + opts.path.replace(/:(\w+)/g, '{$1}'),
    tags: [opts.tag],
    summary: opts.summary,
    description: opts.description,
    security: opts.auth ? [{ session: [] }] : [],
    request: {
      params: params.length ? (z.object(Object.fromEntries(params.map((p) => [p, z.string()]))) as never) : undefined,
      query: opts.query as never,
      body: opts.body ? { content: { [opts.multipart ? 'multipart/form-data' : 'application/json']: { schema: opts.body } } } : undefined,
    },
    responses: {
      [opts.status ?? 200]: { description: 'Succès', content },
      400: { description: 'Données invalides' },
      ...(opts.auth ? { 401: { description: 'Non connecté' }, 403: { description: 'Accès refusé' } } : {}),
      404: { description: 'Introuvable' },
    },
  })
  const run = async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (opts.auth && !req.user) throw unauthorized()
      const body = opts.body ? opts.body.parse(opts.multipart ? decodeMultipart(req.body) : (req.body ?? {})) : undefined
      const query = opts.query ? opts.query.parse(req.query) : undefined
      const out = await handler({ req, res, body, query, params: req.params as Record<string, string>, user: req.user ?? null })
      if (!res.headersSent) {
        if (out === undefined) res.status(opts.status ?? 204).end()
        else res.status((res.locals.status as number | undefined) ?? opts.status ?? 200).json(out)
      }
    } catch (e) {
      next(e)
    }
  }
  router[opts.method](opts.path, ...(opts.pre ?? []), run)
}

/** Les champs multipart arrivent en texte : les valeurs JSON (`[…]`, `{…}`) sont décodées. */
function decodeMultipart(body: Record<string, unknown> = {}) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(body)) {
    if (typeof v === 'string' && /^\s*[[{]/.test(v)) {
      try {
        out[k] = JSON.parse(v)
        continue
      } catch {
        /* texte brut */
      }
    }
    out[k] = v
  }
  return out
}

export function openApiDocument() {
  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'API R6 — Manifestations scientifiques',
      version: '2.0.0',
      description:
        'API du module R6 (CDC v6). Authentification par cookie de session `r6_session`. Les requêtes qui modifient des données exigent l’en-tête `X-R6-Client` (protection CSRF). Erreurs : `{ error: { code, message, details } }`.',
    },
    servers: [{ url: '/' }],
  })
}
