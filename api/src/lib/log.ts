import { prisma, type Db } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'

/** Journal horodaté des actions (validations, décisions, paiements, présences…). */
export function log(
  e: { actorId?: string | null; action: string; entity: string; entityId: string; data?: Prisma.InputJsonValue },
  db: Db = prisma,
) {
  return db.activityLog.create({ data: { actorId: e.actorId ?? null, action: e.action, entity: e.entity, entityId: e.entityId, data: e.data } })
}
