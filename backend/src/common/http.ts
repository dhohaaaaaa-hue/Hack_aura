import { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi'
import type { NextFunction, Request, Response, Router } from 'express'
import { z, type ZodType } from 'zod'
import type { AuthContext } from './auth.js'
import { unauthorized } from './errors.js'

/** Registre OpenAPI alimenté automatiquement par chaque route déclarée avec `route()`. */
export const registry = new OpenAPIRegistry()

registry.registerComponent('securitySchemes', 'cookieAuth', {
  type: 'apiKey',
  in: 'cookie',
  name: 'r6_session',
  description: 'Jeton de session (JWT signé, cookie httpOnly) obtenu via POST /api/auth/login.',
})

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'

export interface RouteContext<B, Q, P> {
  req: Request
  res: Response
  body: B
  query: Q
  params: P
  auth: AuthContext | null
}

export interface AuthedContext<B, Q, P> extends RouteContext<B, Q, P> {
  auth: AuthContext
}

interface RouteOptions<B extends ZodType | undefined, Q extends ZodType | undefined, P extends ZodType | undefined> {
  method: Method
  path: string
  tags: string[]
  summary: string
  description?: string
  body?: B
  query?: Q
  params?: P
  /** true : authentification obligatoire ; false : route publique. */
  auth: boolean
  /** multipart/form-data (le corps est validé après multer). */
  multipart?: boolean
  /** middleware(s) exécutés avant la validation (ex. multer). */
  pre?: Array<(req: Request, res: Response, next: NextFunction) => void>
  status?: number
  produces?: 'json' | 'pdf' | 'csv'
}

type Infer<T> = T extends ZodType ? z.infer<T> : undefined
type InferParams<T> = T extends ZodType ? z.infer<T> : Record<string, string>

const toOpenApiPath = (p: string) => p.replace(/:([A-Za-z0-9_]+)/g, '{$1}')

export function route<B extends ZodType | undefined = undefined, Q extends ZodType | undefined = undefined, P extends ZodType | undefined = undefined>(
  router: Router,
  basePath: string,
  opts: RouteOptions<B, Q, P> & { auth: true },
  handler: (ctx: AuthedContext<Infer<B>, Infer<Q>, InferParams<P>>) => Promise<unknown>,
): void
export function route<B extends ZodType | undefined = undefined, Q extends ZodType | undefined = undefined, P extends ZodType | undefined = undefined>(
  router: Router,
  basePath: string,
  opts: RouteOptions<B, Q, P> & { auth: false },
  handler: (ctx: RouteContext<Infer<B>, Infer<Q>, InferParams<P>>) => Promise<unknown>,
): void
export function route(
  router: Router,
  basePath: string,
  opts: RouteOptions<ZodType | undefined, ZodType | undefined, ZodType | undefined>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (ctx: any) => Promise<unknown>,
): void {
  const fullPath = `/api${basePath}${opts.path === '/' ? '' : opts.path}`
  const paramNames = [...opts.path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1])
  const paramsSchema =
    opts.params ?? (paramNames.length ? z.object(Object.fromEntries(paramNames.map((n) => [n, z.string()]))) : undefined)

  const contentType = opts.multipart ? 'multipart/form-data' : 'application/json'
  const okContent =
    opts.produces === 'pdf'
      ? { 'application/pdf': { schema: { type: 'string' as const, format: 'binary' } } }
      : opts.produces === 'csv'
        ? { 'text/csv': { schema: { type: 'string' as const } } }
        : { 'application/json': { schema: { type: 'object' as const } } }

  registry.registerPath({
    method: opts.method,
    path: toOpenApiPath(fullPath),
    tags: opts.tags,
    summary: opts.summary,
    description: opts.description,
    security: opts.auth ? [{ cookieAuth: [] }] : [],
    request: {
      params: paramsSchema as never,
      query: opts.query as never,
      body: opts.body ? { content: { [contentType]: { schema: opts.body } } } : undefined,
    },
    responses: {
      [opts.status ?? 200]: { description: 'Succès', content: okContent },
      400: { description: 'Données invalides' },
      ...(opts.auth ? { 401: { description: 'Non authentifié' }, 403: { description: 'Accès refusé' } } : {}),
      404: { description: 'Introuvable' },
    },
  })

  const handlers: Array<(req: Request, res: Response, next: NextFunction) => unknown> = [...(opts.pre ?? [])]
  handlers.push(async (req, res, next) => {
    try {
      if (opts.auth && !req.auth) throw unauthorized()
      const body = opts.body ? opts.body.parse(normaliseMultipart(req.body, opts.multipart)) : undefined
      const query = opts.query ? opts.query.parse(req.query) : undefined
      const params = paramsSchema ? paramsSchema.parse(req.params) : undefined
      const result = await handler({ req, res, body, query, params, auth: req.auth ?? null })
      if (!res.headersSent) {
        if (result === undefined) res.status(opts.status ?? 204).end()
        else res.status(opts.status ?? 200).json(result)
      }
    } catch (err) {
      next(err)
    }
  })
  router[opts.method](`${basePath}${opts.path === '/' ? '' : opts.path}` || '/', ...(handlers as never[]))
}

/** Les champs multipart arrivent en chaînes : on décode les champs JSON (préfixés par `{` ou `[`). */
function normaliseMultipart(body: unknown, multipart?: boolean) {
  if (!multipart || !body || typeof body !== 'object') return body ?? {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (typeof v === 'string' && /^\s*[[{]/.test(v)) {
      try {
        out[k] = JSON.parse(v)
        continue
      } catch {
        /* garde la chaîne */
      }
    }
    out[k] = v
  }
  return out
}

/** Schéma de pagination commun. */
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().max(200).optional(),
})

export function paginate(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize }
}

export function paged<T>(items: T[], total: number, page: number, pageSize: number) {
  return { items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) }
}

export const idParam = z.object({ id: z.string().min(1).max(64) })
