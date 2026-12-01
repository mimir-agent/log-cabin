import { describe, expect, it } from 'vitest';
import { buildIcs, type IcsCall } from './ics';

const call: IcsCall = {
	icsUid: 'a@cabin.example.com',
	title: 'Committee',
	description: 'Weekly sync',
	dtstartLocal: '2026-12-08T15:00',
	tzid: 'America/Los_Angeles',
	durationMin: 30,
	rrule: 'FREQ=WEEKLY;BYDAY=TU',
	sequence: 2,
	url: 'https://cabin.example.com/calls/scheduled/a',
	place: 'Ops',
	organizer: { name: 'Smith, Jo: "JJ"', email: 'jo@example.com' },
	attendees: [{ name: 'Bo', email: 'bo@example.com' }],
	cancelled: ['2026-12-15T15:00'],
	overrides: []
};
const unfolded = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n');

describe('buildIcs', () => {
	it('quotes a name in CN and drops its quotes', () => {
		const lines = unfolded(buildIcs(call, 'REQUEST', 0));
		expect(lines).toContain('ORGANIZER;CN="Smith, Jo: JJ":mailto:jo@example.com');
	});

	it('folds lines at 75 octets', () => {
		const long = buildIcs({ ...call, description: 'é'.repeat(100) }, 'REQUEST', 0);
		const encoder = new TextEncoder();
		for (const line of long.split('\r\n'))
			expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
		expect(unfolded(long).find((l) => l.startsWith('DESCRIPTION:'))).toBe(
			`DESCRIPTION:${'é'.repeat(100)}`
		);
	});

	it('writes EXDATE and RRULE in a request, and CANCEL with the same sequence', () => {
		const request = unfolded(buildIcs(call, 'REQUEST', 0));
		expect(request).toContain('EXDATE;TZID=America/Los_Angeles:20261215T150000');
		expect(request).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU');
		const cancel = unfolded(buildIcs(call, 'CANCEL', 0));
		expect(cancel).toContain('METHOD:CANCEL');
		expect(cancel).toContain('STATUS:CANCELLED');
		expect(cancel).toContain('SEQUENCE:2');
	});
});
