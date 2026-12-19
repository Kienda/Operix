import { jsonObject } from '../security/authorization';

/** First valid IANA timezone in the list, else UTC. */
export function safeTimeZone(...candidates: Array<string | null | undefined>): string {
  for (const timeZone of candidates) {
    if (!timeZone) continue;
    try {
      new Intl.DateTimeFormat('en', { timeZone });
      return timeZone;
    } catch {
      // Ignore a malformed stored timezone and try the next one.
    }
  }
  return 'UTC';
}

/** Calendar day (YYYY-MM-DD) of an instant in the given timezone. */
export const localDate = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);

interface ShiftRecord {
  id: string;
  status: string;
  data: unknown;
  createdAt: Date;
  branch?: { name: string } | null;
}

/**
 * What an employee sees about one of their shifts: recorded facts only.
 * GPS coordinates, the approver and internal notes are not included, and
 * lateness or absence is not inferred because no schedule is recorded.
 */
export function ownAttendanceShift(record: ShiftRecord, timeZone: string) {
  const data = jsonObject(record.data);
  const checkIn = jsonObject(data.checkIn);
  const checkOut = jsonObject(data.checkOut);
  const instant = (value: unknown) => {
    const at = typeof value === 'string' ? new Date(value) : null;
    return at && Number.isFinite(at.getTime()) ? at : null;
  };
  const checkInAt = instant(checkIn.capturedAt) ?? record.createdAt;
  const checkOutAt = instant(checkOut.capturedAt);
  return {
    id: record.id,
    date: localDate(checkInAt, timeZone),
    timeZone,
    branch: record.branch?.name ?? null,
    checkInAt: checkInAt.toISOString(),
    checkOutAt: checkOutAt?.toISOString() ?? null,
    durationMinutes: typeof data.durationMinutes === 'number' ? data.durationMinutes : null,
    state: checkOutAt ? ('completed' as const) : ('open' as const),
    review:
      record.status === 'PENDING'
        ? ('pending' as const)
        : data.approvedAt
          ? ('approved' as const)
          : null,
    outsideSite: checkIn.geofenceResult === 'outside',
  };
}
