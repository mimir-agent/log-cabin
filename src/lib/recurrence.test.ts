import { describe, expect, it } from 'vitest';
import { parseRrule, endBefore, epochToLocal, expand, localToEpoch } from './recurrence';

const LA = 'America/Los_Angeles';
const year = [Date.UTC(2026, 0, 1), Date.UTC(2027, 0, 1)] as const;
const ids = (rrule: string | null, start: string, to: number = year[1]) =>
	expand(rrule, start, LA, year[0], to).map((o) => o.recurrenceId.slice(0, 10));

describe('expand', () => {
	it('keeps 3 PM in Los Angeles across both clock changes, and moves for London', () => {
		const days = expand('FREQ=WEEKLY', '2026-03-03T15:00', LA, year[0], year[1]);
		const hour = (zone: string, i: number) => epochToLocal(days[i].start, zone).slice(11);
		const at = (date: string) => days.findIndex((d) => d.recurrenceId.startsWith(date));
		expect(days.every((d) => epochToLocal(d.start, LA).endsWith('T15:00'))).toBe(true);
		// US clocks change Mar 8, Britain's Mar 29: London sees 22:00 for three weeks.
		expect(hour('Europe/London', at('2026-03-03'))).toBe('23:00');
		expect(hour('Europe/London', at('2026-03-10'))).toBe('22:00');
		expect(hour('Europe/London', at('2026-03-31'))).toBe('23:00');
		// In autumn Britain changes Oct 25 and the US Nov 1: London sees 22:00 for one week.
		expect(hour('Europe/London', at('2026-10-27'))).toBe('22:00');
		expect(hour('Europe/London', at('2026-11-03'))).toBe('23:00');
	});

	it('finds the 2nd and last Tuesdays for twelve months', () => {
		const second = ids('FREQ=MONTHLY;BYDAY=2TU', '2026-12-08T15:00', Date.UTC(2027, 11, 31));
		expect(second).toHaveLength(13);
		expect(second.slice(0, 3)).toEqual(['2026-12-08', '2027-01-12', '2027-02-09']);
		const last = ids('FREQ=MONTHLY;BYDAY=-1TU', '2026-12-29T15:00', Date.UTC(2027, 3, 1));
		expect(last).toEqual(['2026-12-29', '2027-01-26', '2027-02-23', '2027-03-30']);
	});

	it('skips months without a 31st', () => {
		const days = ids('FREQ=MONTHLY;BYMONTHDAY=31', '2026-01-31T09:00', Date.UTC(2026, 6, 1));
		expect(days).toEqual(['2026-01-31', '2026-03-31', '2026-05-31']);
		expect(ids('FREQ=MONTHLY;BYMONTHDAY=-1', '2026-01-31T09:00', Date.UTC(2026, 3, 1))).toEqual([
			'2026-01-31',
			'2026-02-28',
			'2026-03-31'
		]);
	});

	it('does weekdays, every 2 weeks on chosen days, COUNT and UNTIL', () => {
		const to = Date.UTC(2026, 0, 20);
		expect(ids('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '2026-01-05T09:00', to)).toHaveLength(11);
		expect(ids('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH', '2026-01-06T09:00', to)).toEqual([
			'2026-01-06',
			'2026-01-08'
		]);
		expect(ids('FREQ=DAILY;COUNT=3', '2026-01-05T09:00')).toHaveLength(3);
		const until = localToEpoch('2026-01-07T09:00', LA);
		expect(ids(endBefore('FREQ=DAILY', until), '2026-01-05T09:00')).toEqual([
			'2026-01-05',
			'2026-01-06',
			'2026-01-07'
		]);
	});

	it('returns a one-off only inside the window', () => {
		expect(ids(null, '2026-06-01T10:00')).toEqual(['2026-06-01']);
		expect(ids(null, '2025-06-01T10:00')).toEqual([]);
	});

	it('refuses rules that parse but cannot be expanded', () => {
		for (const bad of [
			'FREQ=DAILY;INTERVAL=1000000000',
			'FREQ=WEEKLY;INTERVAL=99999999999',
			'FREQ=MONTHLY;BYMONTHDAY=32',
			'FREQ=MONTHLY;BYDAY=9MO',
			'FREQ=DAILY;COUNT=abc',
			'FREQ=DAILY;COUNT=0'
		]) {
			expect(() => parseRrule(bad), bad).toThrow();
		}
	});
});
