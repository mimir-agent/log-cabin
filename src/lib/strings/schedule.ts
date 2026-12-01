import { dayCodes, parseRrule, nthWeekdayOf, weekdayOf } from '../recurrence';

// Scheduled calls: the create dialog, recurrence sentences, status words, call page,
// reminder and invitation mail. The .ics SUMMARY and DESCRIPTION are the call's own title
// and description; the .ics has no other text.

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ordinals: Record<number, string> = {
	1: 'first',
	2: 'second',
	3: 'third',
	4: 'fourth',
	[-1]: 'last'
};
const ordinalDay = (n: number) => {
	const suffix =
		n % 100 >= 11 && n % 100 <= 13
			? 'th'
			: (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th');
	return `${n}${suffix}`;
};

/** The rule as a sentence: "Every 2 weeks on Tuesday", "Every month on the second Tuesday". */
function sentence(rrule: string | null, dtstartLocal: string): string {
	if (rrule === null) return schedule.repeat.none;
	const rule = parseRrule(rrule);
	const days = rule.byDay.map((b) => weekdays[b.day]);
	const every = rule.interval === 1 ? '' : `${rule.interval} `;
	let text: string;
	if (rule.freq === 'DAILY') text = rule.interval === 1 ? 'Every day' : `Every ${every}days`;
	else if (rule.freq === 'WEEKLY') {
		const weekday =
			rule.byDay.length === 5 &&
			rule.interval === 1 &&
			!rule.byDay.some((b) => b.day === 0 || b.day === 6);
		text = weekday
			? 'Every weekday (Mon–Fri)'
			: `Every ${rule.interval === 1 ? 'week' : `${every}weeks`} on ${(days.length ? days : [weekdays[weekdayOf(dtstartLocal)]]).join(', ')}`;
	} else {
		const month = rule.interval === 1 ? 'month' : `${every}months`;
		const nth = rule.byDay[0]?.n;
		if (nth) text = `Every ${month} on the ${ordinals[nth]} ${days[0]}`;
		else if (rule.byMonthDay[0] === -1) text = `Every ${month} on the last day`;
		else
			text = `Every ${month} on the ${ordinalDay(rule.byMonthDay[0] ?? Number(dtstartLocal.slice(8, 10)))}`;
	}
	if (rule.count !== null) text += `, ${rule.count} times`;
	return text;
}

export const schedule = {
	title: 'Schedule a call',
	editTitle: 'Edit call',
	button: 'Schedule',
	buttonEdit: 'Save',
	cancel: 'Cancel',
	upcoming: 'Upcoming',
	noUpcoming: 'No upcoming calls',
	past: 'Past',
	repeats: 'Repeats',
	today: 'Today',
	tomorrow: 'Tomorrow',
	join: 'Join',
	declined: 'You declined',
	inHours: (minutes: number) =>
		minutes >= 60
			? `in ${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ''}`
			: `in ${minutes} min`,
	length: (minutes: number) =>
		minutes >= 60
			? `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ''}`
			: `${minutes} min`,
	organizedBy: (name: string) => `Organized by ${name}`,
	sentence,
	form: {
		titlePlaceholder: 'Call title',
		titleFor: (place: string) => `${place} call`,
		ends: 'Ends',
		endsAt: (time: string) => `Ends ${time}`,
		chipLength: (minutes: number) => `${minutes} min`,
		repeatAt: (sentence: string, time: string) => `${sentence} at ${time}`,
		unitsOf: { daily: 'day', weekly: 'week', 'monthly-date': 'month' },
		monthOnDate: (day: number) => `On day ${day}`,
		monthOnNth: 'Same weekday each month',
		invitees: 'Invite',
		inviteePlaceholder: 'Add people or @teams',
		inviteeNone: 'No one matches.',
		teamCount: (count: number) => (count === 1 ? '1 person' : `${count} people`),
		removeInvitee: (name: string) => `Remove ${name}`,
		changePlace: 'Change channel or chat',
		addDetails: 'Add details',
		emailLine:
			'People you add get an email invite. Anyone in the channel can see the call and join it.',
		date: 'Date',
		time: 'Time',
		length: 'Length',
		repeat: 'Repeat',
		description: 'Description',
		descriptionPlaceholder: 'Add a description',
		lengths: [15, 30, 45, 60, 90, 120],
		custom: 'Custom…',
		every: 'Every',
		endNever: 'Never',
		endOn: 'On',
		endAfter: 'After',
		times: 'calls',
		next: (dates: string[]) => `Next: ${dates.join(' · ')}`,
		done: 'Done'
	},
	repeat: {
		none: 'Does not repeat',
		daily: 'Every day',
		weekdays: 'Every weekday (Mon–Fri)',
		weekly: (weekday: string) => `Every week on ${weekday}`,
		biweekly: (weekday: string) => `Every 2 weeks on ${weekday}`,
		monthlyDate: (date: string) => `Every month on the ${date}`,
		monthlyNth: (nth: string, weekday: string) => `Every month on the ${nth} ${weekday}`,
		monthlyLast: 'Every month on the last day'
	},
	weekdays,
	ordinals,
	ordinalDay,
	dayCodes,
	nthWeekdayOf,
	page: {
		going: 'Going?',
		yes: 'Yes',
		maybe: 'Maybe',
		no: 'No',
		noReply: 'No reply',
		invited: (n: number) => `Invited · ${n}`,
		organizer: 'organizer',
		comingUp: 'Coming up',
		cancelled: 'Cancelled',
		restore: 'Restore',
		edit: 'Edit',
		cancelCall: 'Cancel call',
		keep: 'Keep call',
		scopeThis: 'This call',
		scopeFollowing: 'This and following calls',
		scopeAll: 'All calls',
		cancelTitle: 'Cancel this call?',
		editTitle: 'Edit a repeating call',
		joinFrom: (when: string) => `You can join from ${when}`,
		startsIn: (minutes: number) => `Starts in ${minutes} min`,
		inYourZone: (when: string, zone: string) => `${when} in ${zone}`,
		rsvpSaved: (answer: string) => `Your answer: ${answer}`,
		inRoom: 'Open the call',
		schedule: 'Schedule'
	},
	reminder: {
		title: (call: string) => `${call} starts in 10 minutes`,
		line: (place: string) => `In ${place}`
	},
	mail: {
		subject: (kind: 'new' | 'update' | 'cancel', title: string, when: string) =>
			`${{ new: 'Invitation', update: 'Updated invitation', cancel: 'Cancelled' }[kind]}: ${title}, ${when}`,
		intro: (kind: 'new' | 'update' | 'cancel', organizer: string, title: string) =>
			({
				new: `${organizer} invited you to ${title}.`,
				update: `${organizer} updated ${title}.`,
				cancel: `${organizer} cancelled ${title}.`
			})[kind],
		when: (when: string, rrule: string | null, dtstartLocal: string) =>
			rrule ? `${when} · ${sentence(rrule, dtstartLocal)}` : when,
		where: (place: string) => `In ${place}`,
		open: 'Open in Log Cabin',
		going: 'Are you going?',
		yes: 'Yes',
		maybe: 'Maybe',
		no: 'No',
		note: "Answer with the links above or on the call page. Log Cabin can't see replies sent from your calendar."
	},
	agenda: {
		heading: 'Agenda',
		madeFor: 'Call page',
		carried: (date: string) => `Carried over from ${date}`,
		title: (call: string, date: string) => `${call}, ${date}`,
		notesHeading: 'Notes from the call',
		byline: 'A machine wrote this from the recording. Check it before you rely on it.',
		summaryHeading: 'Summary',
		nextStepsHeading: 'Next steps',
		transcript: 'Transcript and recording',
		link: 'Agenda',
		open: 'Open the agenda'
	},
	errors: {
		notFound: "We couldn't find that scheduled call.",
		noTitle: 'Give the call a title.',
		titleTooLong: 'Keep the title to 120 characters or fewer.',
		badLength: 'A call can last from 5 minutes to 24 hours.',
		badStart: (start: string) => `${start} isn't a valid start. Pick a date and time.`,
		pastStart: "Pick a start time that hasn't passed yet.",
		badRecurrence: (detail: string) => `That repeat setting isn't valid: ${detail}`,
		notOrganizer: 'Only the organizer can change this call.',
		notInvited: "You weren't invited to this call.",
		tooEarly: 'You can join from 5 minutes before the start.',
		badForm: (field: string) => `The form is missing ${field}. Reload the page and try again.`
	}
} as const;
