import { error, redirect } from '@sveltejs/kit';
import { getEnv } from '#lib/server/platform.js';
import { requireMember } from '#lib/server/auth/guard.js';
import {
	cancelScheduledCall,
	joinOccurrence,
	restoreOccurrence,
	scheduledCallPage,
	scopes,
	setRsvp,
	updateScheduledCall
} from '#lib/server/calls/scheduled.js';
import { rsvps, type Rsvp } from '#lib/server/db/schema/index.js';
import { schedule as s } from '#lib/strings/schedule.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const who = requireMember(event);
	const env = getEnv();
	const answer = event.url.searchParams.get('rsvp') as Rsvp | null;
	// The links in the invitation mail answer with one click.
	if (answer && rsvps.includes(answer)) await setRsvp(env, who, event.params.id, answer);
	return { call: await scheduledCallPage(env, who, event.params.id), now: Date.now() };
};

async function formOf(event: Parameters<Actions[string]>[0]) {
	const form = await event.request.formData();
	const get = (name: string) => {
		const value = form.get(name);
		if (typeof value !== 'string') throw new Error(s.errors.badForm(name));
		return value;
	};
	const oneOf = <T extends string>(name: string, allowed: readonly T[]) => {
		const value = get(name);
		if (!(allowed as readonly string[]).includes(value)) error(400, s.errors.badForm(name));
		return value as T;
	};
	return { who: requireMember(event), get, oneOf };
}

export const actions: Actions = {
	rsvp: async (event) => {
		const { who, oneOf } = await formOf(event);
		await setRsvp(getEnv(), who, event.params.id, oneOf('answer', rsvps));
	},
	join: async (event) => {
		const { who, get } = await formOf(event);
		const room = await joinOccurrence(getEnv(), who, event.params.id, get('occurrence'));
		redirect(303, `/calls/${room}`);
	},
	cancel: async (event) => {
		const { who, get, oneOf } = await formOf(event);
		await cancelScheduledCall(
			getEnv(),
			who,
			event.params.id,
			oneOf('scope', scopes),
			get('occurrence'),
			event.url.origin
		);
	},
	edit: async (event) => {
		const { who, get, oneOf } = await formOf(event);
		await updateScheduledCall(
			getEnv(),
			who,
			event.params.id,
			oneOf('scope', scopes),
			get('occurrence'),
			{
				title: get('title'),
				description: get('description'),
				start: `${get('date')}T${get('time')}`,
				durationMin: Number(get('length')),
				rrule: get('rrule') || null
			},
			event.url.origin
		);
	},
	restore: async (event) => {
		const { who, get } = await formOf(event);
		await restoreOccurrence(getEnv(), who, event.params.id, get('occurrence'), event.url.origin);
	}
};
