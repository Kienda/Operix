import { describe, expect, it } from 'vitest';
import { ownAttendanceShift, safeTimeZone } from './own-attendance';

const record = (data: unknown, status = 'COMPLETED') => ({
  id: 'shift',
  status,
  data,
  createdAt: new Date('2026-12-01T02:00:00Z'),
  branch: { name: 'Conakry' },
});

describe('own attendance projection', () => {
  it('assigns the day in the work site timezone, not UTC', () => {
    const shift = record({ checkIn: { capturedAt: '2026-12-01T02:00:00Z' } });
    expect(ownAttendanceShift(shift, 'Africa/Conakry').date).toBe('2026-12-01');
    expect(ownAttendanceShift(shift, 'America/New_York').date).toBe('2026-11-30');
  });
  it('returns recorded facts without coordinates, approver or internal reason', () => {
    const shift = ownAttendanceShift(
      record(
        {
          checkIn: {
            capturedAt: '2026-12-01T08:00:00Z',
            latitude: 9.5,
            longitude: -13.7,
            geofenceResult: 'outside',
          },
          checkOut: { capturedAt: '2026-12-01T16:30:00Z', latitude: 9.5 },
          durationMinutes: 510,
          flagReason: 'Outside assigned geofence',
          approvedBy: 'supervisor',
          approvedAt: '2026-12-02T08:00:00Z',
        },
        'COMPLETED',
      ),
      'Africa/Conakry',
    );
    expect(shift).toEqual({
      id: 'shift',
      date: '2026-12-01',
      timeZone: 'Africa/Conakry',
      branch: 'Conakry',
      checkInAt: '2026-12-01T08:00:00.000Z',
      checkOutAt: '2026-12-01T16:30:00.000Z',
      durationMinutes: 510,
      state: 'completed',
      review: 'approved',
      outsideSite: true,
    });
  });
  it('does not confuse an unreviewed finished shift with an open one', () => {
    const finished = record(
      {
        checkIn: { capturedAt: '2026-12-01T08:00:00Z' },
        checkOut: { capturedAt: '2026-12-01T09:00:00Z' },
      },
      'PENDING',
    );
    expect(ownAttendanceShift(finished, 'UTC')).toMatchObject({
      state: 'completed',
      review: 'pending',
    });
    expect(ownAttendanceShift(record({}, 'ACTIVE'), 'UTC')).toMatchObject({
      state: 'open',
      review: null,
      checkOutAt: null,
      durationMinutes: null,
    });
  });
  it('skips malformed stored timezones', () => {
    expect(safeTimeZone('Not/AZone', 'Africa/Conakry')).toBe('Africa/Conakry');
    expect(safeTimeZone(null, 'bad')).toBe('UTC');
  });
});
