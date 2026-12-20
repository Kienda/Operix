import { ConflictException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@operix/database';
import { setTimeout as delay } from 'node:timers/promises';

/** PostgreSQL reports the same conflict as P2010 when a raw statement (numbering) detects it. */
function isConflict(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return (
    error.code === 'P2034' ||
    (error.code === 'P2010' && ['40001', '40P01'].includes(String(error.meta?.code)))
  );
}
/** Retry the whole command, never a fragment of a financial/stock posting. */
export async function serializable<T>(
  db: PrismaClient,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      return await db.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 10000,
      });
    } catch (error) {
      if (!isConflict(error)) throw error;
      await delay(5 * (attempt + 1) + Math.random() * 25);
    }
  }
  throw new ConflictException('Concurrent operation; retry the same request');
}
