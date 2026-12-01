import { epochToLocal, icsUtc, localToEpoch, zoneOffset } from '../../recurrence';

// The invitation as an iCalendar file (RFC 5545), so the call lands in people's own
// calendars. Log Cabin sends its own reminder, so there is no VALARM.

export type IcsCall = {
	icsUid: string;
	title: string;
	description: string;
	dtstartLocal: string;
	tzid: string;
	durationMin: number;
	rrule: string | null;
	sequence: number;
	url: string;
	place: string;
	organizer: { name: string; email: string };
	attendees: { name: string; email: string }[];
	/** Cancelled dates: the original local start. */
	cancelled: string[];
	overrides: {
		recurrenceId: string;
		title: string;
		description: string;
		dtstartLocal: string;
		durationMin: number;
	}[];
};

/** A parameter value is quoted, not backslash-escaped, and has no room for a quote. */
const param = (value: string) => `"${value.replace(/"/g, '')}"`;

const escapeText = (text: string) =>
	text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Folds a line at 75 octets, continuing with a space. */
function fold(line: string): string {
	const encoder = new TextEncoder();
	const out: string[] = [];
	let current = '';
	for (const char of line) {
		const limit = out.length === 0 ? 75 : 74;
		if (encoder.encode(current + char).length > limit) {
			out.push(current);
			current = '';
		}
		current += char;
	}
	out.push(current);
	return out.join('\r\n ');
}

const compact = (local: string) => local.replace(/[-:]/g, '') + '00';

function addMinutes(local: string, tzid: string, minutes: number): string {
	return epochToLocal(localToEpoch(local, tzid) + minutes * 60_000, tzid);
}

const formatOffset = (ms: number) => {
	const minutes = Math.abs(ms) / 60_000;
	const sign = ms < 0 ? '-' : '+';
	return `${sign}${String(Math.floor(minutes / 60)).padStart(2, '0')}${String(minutes % 60).padStart(2, '0')}`;
};

/**
 * A VTIMEZONE listing each clock change from the year before the first start for ten years,
 * one observance per change. Apple Calendar and Outlook need one for every TZID.
 */
function vtimezone(tzid: string, firstYear: number): string[] {
	const step = 6 * 3_600_000;
	const lines = ['BEGIN:VTIMEZONE', `TZID:${tzid}`];
	let previous = Date.UTC(firstYear - 1, 0, 1);
	let before = zoneOffset(previous, tzid);
	const end = Date.UTC(firstYear + 10, 0, 1);
	const changes: { at: number; from: number; to: number }[] = [];
	for (let at = previous + step; at < end; at += step) {
		const offset = zoneOffset(at, tzid);
		if (offset !== before) {
			let exact = previous;
			while (zoneOffset(exact, tzid) === before) exact += 3_600_000;
			changes.push({ at: exact, from: before, to: offset });
			before = offset;
		}
		previous = at;
	}
	const initial = zoneOffset(Date.UTC(firstYear - 1, 0, 1), tzid);
	const observance = (name: 'STANDARD' | 'DAYLIGHT', start: string, from: number, to: number) => [
		`BEGIN:${name}`,
		`DTSTART:${compact(start)}`,
		`TZOFFSETFROM:${formatOffset(from)}`,
		`TZOFFSETTO:${formatOffset(to)}`,
		`END:${name}`
	];
	if (changes.length === 0) {
		lines.push(...observance('STANDARD', `${firstYear - 1}-01-01T00:00`, initial, initial));
	}
	for (const { at, from, to } of changes) {
		const wall = new Date(at + from).toISOString().slice(0, 16);
		lines.push(...observance(to > from ? 'DAYLIGHT' : 'STANDARD', wall, from, to));
	}
	lines.push('END:VTIMEZONE');
	return lines;
}

function vevent(call: IcsCall, stamp: string, fields: string[]): string[] {
	return [
		'BEGIN:VEVENT',
		`UID:${call.icsUid}`,
		`DTSTAMP:${stamp}`,
		`SEQUENCE:${call.sequence}`,
		...fields,
		`URL:${call.url}`,
		`LOCATION:${escapeText(call.url)}`,
		`ORGANIZER;CN=${param(call.organizer.name)}:mailto:${call.organizer.email}`,
		...call.attendees.map(
			(a) => `ATTENDEE;CN=${param(a.name)};RSVP=FALSE;PARTSTAT=NEEDS-ACTION:mailto:${a.email}`
		),
		'END:VEVENT'
	];
}

/** The series, with a VEVENT per changed date. METHOD:CANCEL cancels the whole series. */
export function buildIcs(call: IcsCall, method: 'REQUEST' | 'CANCEL', now: number): string {
	const stamp = icsUtc(now);
	const when = (local: string, minutes: number) => [
		`DTSTART;TZID=${call.tzid}:${compact(local)}`,
		`DTEND;TZID=${call.tzid}:${compact(addMinutes(local, call.tzid, minutes))}`
	];
	const main = vevent(call, stamp, [
		`SUMMARY:${escapeText(call.title)}`,
		`DESCRIPTION:${escapeText(call.description)}`,
		...when(call.dtstartLocal, call.durationMin),
		...(call.rrule ? [`RRULE:${call.rrule}`] : []),
		...call.cancelled.map((id) => `EXDATE;TZID=${call.tzid}:${compact(id)}`),
		...(method === 'CANCEL' ? ['STATUS:CANCELLED'] : [])
	]);
	const overrides = call.overrides.flatMap((o) =>
		vevent(call, stamp, [
			`RECURRENCE-ID;TZID=${call.tzid}:${compact(o.recurrenceId)}`,
			`SUMMARY:${escapeText(o.title)}`,
			`DESCRIPTION:${escapeText(o.description)}`,
			...when(o.dtstartLocal, o.durationMin)
		])
	);
	const firstYear = Number(call.dtstartLocal.slice(0, 4));
	return (
		[
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Log Cabin//Scheduled calls//EN',
			'CALSCALE:GREGORIAN',
			`METHOD:${method}`,
			...vtimezone(call.tzid, firstYear),
			...main,
			...(method === 'REQUEST' ? overrides : [])
		]
			.map(fold)
			.join('\r\n') + '\r\n'
	);
}
