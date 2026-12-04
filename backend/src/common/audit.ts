import type { Prisma } from '../generated/prisma/client.js'
import { prisma, type Db } from './prisma.js'

/** Journal d'audit : qui a fait quoi, quand, sur quelle entité. */
export async function audit(
  entry: { actorId?: string | null; action: string; entity: string; entityId: string; metadata?: Prisma.InputJsonValue; ip?: string },
  db: Db = prisma,
) {
  await db.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      metadata: entry.metadata,
      ip: entry.ip,
    },
  })
}
