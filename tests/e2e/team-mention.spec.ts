// Mentioning a team with @ in a new thread: the list shows people, a divider, then the team;
// the chip saves with the thread; each other member gets one inbox item and the author none.
// A person named directly and through the team gets one item. Renaming the team renames old chips.
import { devices, expect, test, type Page } from '@playwright/test';
import { d1 } from './database.ts';
import { baseURL, crew, notes, people, posts, project, type Person } from './fixtures.ts';

test.describe.configure({ mode: 'serial' });

const team = { id: '01E2ETEAM0000000000000000', handle: 'committee' };

test.beforeAll(() => {
	d1(
		`INSERT OR IGNORE INTO teams (id, handle, name, emoji, open, created_by, created_at) VALUES ('${team.id}', '${team.handle}', 'Committee', '🪵', 1, '${people.eve.id}', 1);`
	);
	for (const who of ['ada', 'bo', 'cy'] as const)
		d1(
			`INSERT OR IGNORE INTO team_members (team_id, user_id, added_by, added_at) VALUES ('${team.id}', '${people[who].id}', '${people.eve.id}', 1);`
		);
});

async function signIn(browser: import('@playwright/test').Browser, who: Person): Promise<Page> {
	const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
	await context.addCookies([{ name: 'campfire_session', value: people[who].token, url: baseURL }]);
	return context.newPage();
}

/** The inbox rows about `title`. The job queue writes them a moment after the post, so reload until one shows. */
async function inboxRows(page: Page, title: string, expected: number) {
	const rows = page.getByRole('listitem').filter({ hasText: title });
	if (expected === 0) {
		await page.goto('/inbox', { waitUntil: 'networkidle' });
		return rows;
	}
	await expect(async () => {
		await page.goto('/inbox');
		await expect(rows.first()).toBeVisible({ timeout: 1000 });
	}).toPass({ timeout: 30_000 });
	return rows;
}

/** The first probe thread, from the project's list: opening it in the inbox marks its row read and hides it. */
async function openProbe(page: Page) {
	await page.goto(`/projects/${project.id}`, { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'Team mention probe' }).first().click();
}

async function startThread(
	page: Page,
	title: string,
	typed: string,
	pick: string,
	divided = false
) {
	await page.goto(`/projects/${project.id}/new`, { waitUntil: 'networkidle' });
	const dialog = page.getByRole('dialog', { name: 'New thread' });
	await dialog.getByRole('textbox', { name: 'Title' }).fill(title);
	await dialog.locator('.ProseMirror').click();
	await page.keyboard.type(typed);
	if (divided) await expect(page.getByRole('separator')).toBeVisible();
	await page.getByRole('option', { name: pick }).click();
	return dialog;
}

test('a team mention shows in the list, saves as a chip and notifies the other members once', async ({
	browser
}) => {
	const ada = await signIn(browser, 'ada');
	const dialog = await startThread(
		ada,
		'Team mention probe',
		'@c',
		'Committee, team, 3 people',
		true
	);
	await expect(dialog.locator('.team-mention')).toContainText('Committee');

	await dialog.getByRole('button', { name: 'Start thread' }).click();
	await ada.getByRole('link', { name: 'Team mention probe' }).first().click();
	await expect(ada.locator('.team-mention').first()).toContainText('Committee');

	await ada.locator('.team-mention').first().hover();
	await expect(ada.getByText('you', { exact: true })).toBeVisible();
	await expect(ada.getByRole('link', { name: 'Open team' })).toHaveAttribute(
		'href',
		`/members?team=${team.handle}`
	);

	for (const [who, count] of [
		['bo', 1],
		['cy', 1],
		['ada', 0]
	] as const) {
		const page = await signIn(browser, who);
		await expect(await inboxRows(page, 'Team mention probe', count)).toHaveCount(count);
		await page.context().close();
	}
	await ada.context().close();
});

test('naming Bo and the team in one thread gives Bo one item, a direct mention', async ({
	browser
}) => {
	const ada = await signIn(browser, 'ada');
	const dialog = await startThread(ada, 'Direct and team probe', '@Bo', 'Bo');
	await ada.keyboard.type(' @com');
	await ada.getByRole('option', { name: 'Committee, team, 3 people' }).click();
	await dialog.getByRole('button', { name: 'Start thread' }).click();
	await expect(ada.getByRole('link', { name: 'Direct and team probe' }).first()).toBeVisible();

	const bo = await signIn(browser, 'bo');
	const rows = await inboxRows(bo, 'Direct and team probe', 1);
	await expect(rows).toHaveCount(1);
	await expect(rows).not.toContainText('your team');
	await ada.context().close();
	await bo.context().close();
});

test('a renamed team shows its new name on old chips', async ({ browser }) => {
	d1(`UPDATE teams SET name = 'Steering' WHERE id = '${team.id}';`);
	const bo = await signIn(browser, 'bo');
	await openProbe(bo);
	await expect(bo.locator('.team-mention').first()).toContainText('Steering');
	await bo.context().close();
});

test('on a phone, tapping the chip opens a sheet that scrolls and offers Leave', async ({
	browser
}) => {
	const context = await browser.newContext({ ...devices['iPhone 13'], baseURL });
	await context.addCookies([{ name: 'campfire_session', value: people.cy.token, url: baseURL }]);
	const cy = await context.newPage();
	await (await inboxRows(cy, 'Team mention probe', 1)).first().getByRole('link').first().click();
	await cy.locator('.team-mention').first().tap();
	const sheet = cy.getByRole('dialog');
	await expect(sheet.getByText('you', { exact: true })).toBeVisible();
	await expect(sheet.getByRole('button', { name: 'Leave' })).toBeVisible();
	await expect(sheet.locator('.scroll')).toHaveCSS('overflow-y', /auto|scroll/);
	await context.close();
});

test('a new handle leaves old posts as they were and the card links to the new one', async ({
	browser
}) => {
	d1(`UPDATE teams SET handle = 'board' WHERE id = '${team.id}';`);
	const bo = await signIn(browser, 'bo');
	await openProbe(bo);
	await bo.locator('.team-mention').first().hover();
	await expect(bo.getByRole('link', { name: 'Open team' })).toHaveAttribute(
		'href',
		'/members?team=board'
	);
	await bo.context().close();
});

test('a comment keeps a team chip after a reload', async ({ browser }) => {
	const ada = await signIn(browser, 'ada');
	await ada.goto(`/posts/${posts.packing.id}`, { waitUntil: 'networkidle' });
	await ada.locator('.ProseMirror').last().click();
	await ada.keyboard.type('@board');
	await ada.getByRole('option', { name: /, team, / }).click();
	await ada.getByRole('button', { name: 'Comment', exact: true }).click();
	await expect(ada.locator('.team-mention').first()).toBeVisible();
	await ada.reload({ waitUntil: 'networkidle' });
	await expect(ada.locator('.team-mention').first()).toBeVisible();
	await ada.context().close();
});

test('a chat message keeps a team chip after a reload', async ({ browser }) => {
	const ada = await signIn(browser, 'ada');
	await ada.goto(`/chat/${crew.id}`, { waitUntil: 'networkidle' });
	await ada.locator('.ProseMirror').click();
	await ada.keyboard.type('@board');
	await ada.getByRole('option', { name: /, team, / }).click();
	await ada.keyboard.press('Enter');
	await expect(ada.locator('.team-mention').first()).toBeVisible();
	await ada.reload({ waitUntil: 'networkidle' });
	await expect(ada.locator('.team-mention').first()).toBeVisible();
	await ada.context().close();
});

test('a doc keeps a team chip after a reload', async ({ browser }) => {
	const ada = await signIn(browser, 'ada');
	await ada.goto(`/notes/${notes.trip.id}`, { waitUntil: 'networkidle' });
	await ada.locator('.body .ProseMirror').click();
	await ada.keyboard.press('Control+End');
	await ada.keyboard.type(' @board');
	await ada.getByRole('option', { name: /, team, / }).click();
	await ada.waitForTimeout(3000);
	await ada.reload({ waitUntil: 'networkidle' });
	await expect(ada.locator('.body .team-mention')).toBeVisible();
	await ada.context().close();
});

test('a deleted team’s old chips are a muted word, not a button', async ({ browser }) => {
	d1(`DELETE FROM team_members WHERE team_id = '${team.id}';`);
	d1(`DELETE FROM teams WHERE id = '${team.id}';`);
	const bo = await signIn(browser, 'bo');
	await openProbe(bo);
	const chip = bo.locator('.team-mention').first();
	await expect(chip).toHaveAttribute('data-gone', '');
	await expect(bo.getByRole('button', { name: /@/ })).toHaveCount(0);
	await bo.context().close();
});
