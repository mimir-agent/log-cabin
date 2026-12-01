// Recurring calls. A series is a first start as local wall time in a zone plus an RFC 5545
// RRULE, and every date is worked out in that zone's wall time before it becomes an instant,
// so 3 PM in Los Angeles is 3 PM in Los Angeles on both sides of a clock change. The server
// (list, reminders, .ics) and the custom picker's preview use this one expansion.

/** 0 is Sunday, as Date.getUTCDay. */
export const dayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

export type Rule = {
	freq: 'DAILY' | 'WEEKLY' | 'MONTHLY';
	interval: number;
	/** `n` is the nth such weekday of the month (-1 the last); null is every one. */
	byDay: { n: number | null; day: number }[];
	/** Negative counts from the month's end: -1 is its last day. */
	byMonthDay: number[];
	count: number | null;
	/** An instant, inclusive. */
	until: number | null;
};

export type Occurrence = { recurrenceId: string; start: number };

const dayMs = 86_400_000;
/** More periods than any real rule needs to find a date; a rule that reaches it matches nothing. */
const maxPeriods = 5000;
/** The picker's largest "every N". */
export const maxInterval = 99;

export function parseRrule(rrule: string): Rule {
	const rule: Rule = {
		freq: 'DAILY',
		interval: 1,
		byDay: [],
		byMonthDay: [],
		count: null,
		until: null
	};
	for (const part of rrule.split(';')) {
		const [key, value] = part.split('=');
		switch (key) {
			case 'FREQ':
				if (value !== 'DAILY' && value !== 'WEEKLY' && value !== 'MONTHLY') {
					throw new Error(
						`rrule "${rrule}": FREQ must be DAILY, WEEKLY or MONTHLY, got "${value}"`
					);
				}
				rule.freq = value;
				break;
			case 'INTERVAL':
				rule.interval = Number(value);
				break;
			case 'COUNT':
				rule.count = Number(value);
				break;
			case 'UNTIL':
				rule.until = Date.parse(
					value.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z')
				);
				break;
			case 'BYDAY':
				rule.byDay = value.split(',').map((item) => {
					const match = /^(-?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(item);
					if (!match)
						throw new Error(`rrule "${rrule}": BYDAY item "${item}" is not like MO or 2TU`);
					const n = match[1] ? Number(match[1]) : null;
					if (n !== null && (n === 0 || n < -1 || n > 4))
						throw new Error(
							`rrule "${rrule}": BYDAY item "${item}" must be -1 or 1 to 4 of a weekday`
						);
					return {
						n,
						day: dayCodes.indexOf(match[2] as never)
					};
				});
				break;
			case 'BYMONTHDAY':
				rule.byMonthDay = value.split(',').map(Number);
				if (rule.byMonthDay.some((d) => !Number.isInteger(d) || d === 0 || d < -31 || d > 31))
					throw new Error(
						`rrule "${rrule}": BYMONTHDAY must be 1 to 31 or -31 to -1, got "${value}"`
					);
				break;
			default:
				throw new Error(`rrule "${rrule}": unsupported part "${part}"`);
		}
	}
	if (!Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > maxInterval) {
		throw new Error(`rrule "${rrule}": INTERVAL must be a whole number from 1 to ${maxInterval}`);
	}
	if (rule.count !== null && (!Number.isInteger(rule.count) || rule.count < 1)) {
		throw new Error(`rrule "${rrule}": COUNT must be a whole number from 1`);
	}
	if (Number.isNaN(rule.until)) throw new Error(`rrule "${rrule}": UNTIL is not YYYYMMDDTHHMMSSZ`);
	return rule;
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export function formatRrule(rule: Rule): string {
	const parts = [`FREQ=${rule.freq}`];
	if (rule.interval !== 1) parts.push(`INTERVAL=${rule.interval}`);
	if (rule.byDay.length) {
		parts.push(`BYDAY=${rule.byDay.map(({ n, day }) => `${n ?? ''}${dayCodes[day]}`).join(',')}`);
	}
	if (rule.byMonthDay.length) parts.push(`BYMONTHDAY=${rule.byMonthDay.join(',')}`);
	if (rule.count !== null) parts.push(`COUNT=${rule.count}`);
	if (rule.until !== null) parts.push(`UNTIL=${icsUtc(rule.until)}`);
	return parts.join(';');
}

/** An instant as 20261208T230000Z. */
export function icsUtc(at: number): string {
	return new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');
}

type Local = { y: number; m: number; d: number; h: number; mi: number };

function parseLocal(local: string): Local {
	const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(local);
	if (!match) throw new Error(`expected a local time like 2026-12-08T15:00, got "${local}"`);
	const [y, m, d, h, mi] = match.slice(1).map(Number);
	return { y, m, d, h, mi };
}

const formatLocal = ({ y, m, d, h, mi }: Local) =>
	`${pad(y, 4)}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(mi)}`;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string) {
	let format = formatters.get(timeZone);
	if (!format) {
		format = new Intl.DateTimeFormat('en-US', {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			second: 'numeric'
		});
		formatters.set(timeZone, format);
	}
	return format;
}

/** The zone's wall time at this instant, read as if it were UTC. */
function wallAsUtc(at: number, timeZone: string): number {
	const p = Object.fromEntries(
		formatterFor(timeZone)
			.formatToParts(new Date(Math.floor(at / 1000) * 1000))
			.map((part) => [part.type, Number(part.value)])
	);
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** The instant a wall time happens in the zone. A time a clock change skips lands an hour later. */
export function localToEpoch(local: string, timeZone: string): number {
	const { y, m, d, h, mi } = parseLocal(local);
	const wall = Date.UTC(y, m - 1, d, h, mi);
	const first = wall - (wallAsUtc(wall, timeZone) - wall);
	return wall - (wallAsUtc(first, timeZone) - first);
}

export function epochToLocal(at: number, timeZone: string): string {
	const wall = new Date(wallAsUtc(at, timeZone));
	return formatLocal({
		y: wall.getUTCFullYear(),
		m: wall.getUTCMonth() + 1,
		d: wall.getUTCDate(),
		h: wall.getUTCHours(),
		mi: wall.getUTCMinutes()
	});
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The weekday's place in its month: 1..4, or -1 for the 5th (nearly every month lacks one). */
export function nthWeekdayOf(local: string): number {
	const n = Math.ceil(parseLocal(local).d / 7);
	return n === 5 ? -1 : n;
}

export function weekdayOf(local: string): number {
	const { y, m, d } = parseLocal(local);
	return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The dates a rule falls on, as day numbers, in order, from the first day on. */
function* ruleDays(rule: Rule, first: Local): Generator<number> {
	const firstDay = Date.UTC(first.y, first.m - 1, first.d) / dayMs;
	const weekdayOfDay = (day: number) => new Date(day * dayMs).getUTCDay();
	for (let k = 0; k < maxPeriods; k++) {
		const step = k * rule.interval;
		if (rule.freq === 'DAILY') {
			yield firstDay + step;
		} else if (rule.freq === 'WEEKLY') {
			const monday = firstDay - ((weekdayOfDay(firstDay) + 6) % 7) + 7 * step;
			const weekdays = rule.byDay.length ? rule.byDay.map((b) => b.day) : [weekdayOfDay(firstDay)];
			const offsets = weekdays.map((w) => (w + 6) % 7).sort((a, b) => a - b);
			for (const offset of offsets) if (monday + offset >= firstDay) yield monday + offset;
		} else {
			const index = first.y * 12 + first.m - 1 + step;
			const y = Math.floor(index / 12);
			const m = (index % 12) + 1;
			const length = daysInMonth(y, m);
			const dates = new Set<number>();
			if (rule.byDay.length) {
				for (const { n, day } of rule.byDay) {
					const all = Array.from({ length }, (_, i) => i + 1).filter(
						(d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay() === day
					);
					const pick = n === null ? all : [n > 0 ? all[n - 1] : all[all.length + n]];
					for (const d of pick) if (d !== undefined) dates.add(d);
				}
			} else {
				for (const v of rule.byMonthDay.length ? rule.byMonthDay : [first.d]) {
					const d = v > 0 ? v : length + 1 + v;
					if (d >= 1 && d <= length) dates.add(d);
				}
			}
			for (const d of [...dates].sort((a, b) => a - b)) {
				const day = Date.UTC(y, m - 1, d) / dayMs;
				if (day >= firstDay) yield day;
			}
		}
	}
	throw new Error(
		`rule ${formatRrule(rule)} found no end to its dates after ${maxPeriods} periods`
	);
}

/**
 * The occurrences that start in [from, to), at most `limit`, by wall time in `timeZone`.
 * A call with no rule is its one start.
 */
export function expand(
	rrule: string | null,
	dtstartLocal: string,
	timeZone: string,
	from: number,
	to: number,
	limit = 1000
): Occurrence[] {
	const first = parseLocal(dtstartLocal);
	const out: Occurrence[] = [];
	const at = (day: number): Occurrence => {
		const date = new Date(day * dayMs);
		const recurrenceId = formatLocal({
			y: date.getUTCFullYear(),
			m: date.getUTCMonth() + 1,
			d: date.getUTCDate(),
			h: first.h,
			mi: first.mi
		});
		return { recurrenceId, start: localToEpoch(recurrenceId, timeZone) };
	};
	if (rrule === null) {
		const only = { recurrenceId: dtstartLocal, start: localToEpoch(dtstartLocal, timeZone) };
		return only.start >= from && only.start < to ? [only] : [];
	}
	const rule = parseRrule(rrule);
	let seen = 0;
	for (const day of ruleDays(rule, first)) {
		const occurrence = at(day);
		if (occurrence.start >= to || (rule.until !== null && occurrence.start > rule.until)) break;
		if (rule.count !== null && seen >= rule.count) break;
		seen++;
		if (occurrence.start >= from) out.push(occurrence);
		if (out.length >= limit) break;
	}
	return out;
}

/** The rule's text with its end replaced: for "this and following", the old series stops before the split. */
export function endBefore(rrule: string, until: number): string {
	return formatRrule({ ...parseRrule(rrule), count: null, until });
}

/** The zone's offset from UTC at this instant, in milliseconds. */
export function zoneOffset(at: number, timeZone: string): number {
	return wallAsUtc(at, timeZone) - Math.floor(at / 1000) * 1000;
}

export type RepeatForm = {
	repeat: 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly-date' | 'monthly-nth';
	/** Every N days, weeks or months. */
	interval: number;
	/** For weekly: 0 is Sunday; empty means the start's own weekday. */
	days: number[];
	end: 'never' | 'on' | 'after';
	/** 'YYYY-MM-DD', the last day, kept through its end. */
	endOn: string;
	endAfter: number;
};

/** The RRULE a repeat form describes, or null for a call that does not repeat. */
export function ruleFromForm(form: RepeatForm, start: string, timeZone: string): string | null {
	if (form.repeat === 'none') return null;
	const rule: Rule = {
		freq:
			form.repeat === 'daily' ? 'DAILY' : form.repeat.startsWith('monthly') ? 'MONTHLY' : 'WEEKLY',
		interval: form.repeat === 'weekdays' ? 1 : form.interval,
		byDay: [],
		byMonthDay: [],
		count: form.end === 'after' ? form.endAfter : null,
		until: form.end === 'on' ? localToEpoch(`${form.endOn}T23:59`, timeZone) : null
	};
	if (form.repeat === 'weekdays') rule.byDay = [1, 2, 3, 4, 5].map((day) => ({ n: null, day }));
	if (form.repeat === 'weekly') rule.byDay = form.days.map((day) => ({ n: null, day }));
	if (form.repeat === 'monthly-nth')
		rule.byDay = [{ n: nthWeekdayOf(start), day: weekdayOf(start) }];
	return formatRrule(rule);
}
