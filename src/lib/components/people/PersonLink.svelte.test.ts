import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PersonLink from './PersonLink.svelte';

describe('PersonLink', () => {
	it('links the name to the profile', async () => {
		render(PersonLink, { userId: 'user-1', name: 'Ada Lovelace' });

		await expect
			.element(page.getByText('Ada Lovelace'))
			.toHaveAttribute('href', '/people/id/user-1');
	});

	it('links a face to the profile, named for the person', async () => {
		const face = createRawSnippet(() => ({ render: () => '<span>face</span>' }));
		render(PersonLink, { userId: 'user-1', name: 'Ada Lovelace', children: face });

		await expect
			.element(page.getByRole('link', { name: 'Ada Lovelace' }))
			.toHaveAttribute('href', '/people/id/user-1');
	});
});
