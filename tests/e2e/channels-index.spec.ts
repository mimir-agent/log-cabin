// The Channels page is the list of channels. New channel is a quiet button in its header that
// opens the form in a dialog (a sheet on a phone); no form sits on the page.
import { expect, test, type Browser, type BrowserContextOptions } from '@playwright/test';
import { baseURL, people, project } from './fixtures.ts';

const profiles: Record<string, BrowserContextOptions> = {
	phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
	desktop: { viewport: { width: 1280, height: 800 } }
};
// Set SHOTS=<dir> to keep a screenshot of the page and of the open dialog at each size.
const shots = process.env.SHOTS;

async function signIn(browser: Browser, use: BrowserContextOptions) {
	const context = await browser.newContext({ baseURL, ...use });
	await context.addCookies([{ name: 'campfire_session', value: people.ada.token, url: baseURL }]);
	return context.newPage();
}

for (const [profile, use] of Object.entries(profiles)) {
	test(`${profile}: the list is the page, and New channel opens the form in a dialog`, async ({
		browser
	}) => {
		const page = await signIn(browser, use);
		await page.goto('/projects', { waitUntil: 'networkidle' });
		await expect(
			page.getByRole('main').getByRole('link', { name: new RegExp(project.name) })
		).toBeVisible();
		await expect(page.getByRole('textbox', { name: 'Name' })).toHaveCount(0);
		if (shots) await page.screenshot({ path: `${shots}/channels-${profile}.png` });

		await page.getByRole('button', { name: 'New channel' }).click();
		const dialog = page.getByRole('dialog', { name: 'New channel' });
		await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeVisible();
		await expect(dialog.getByRole('checkbox')).toHaveCount(2);
		await expect(dialog.getByRole('button', { name: 'Create channel' })).toBeVisible();
		const box = (await dialog.boundingBox())!;
		const viewport = page.viewportSize()!;
		if (profile === 'phone') {
			expect(box.width).toBe(viewport.width);
			// It rises into place, so wait for it to settle against the bottom edge.
			await expect
				.poll(async () => (await dialog.boundingBox())!.y + (await dialog.boundingBox())!.height)
				.toBeCloseTo(viewport.height, 0);
		} else {
			expect(box.width).toBeLessThan(viewport.width / 2);
		}
		if (shots) await page.screenshot({ path: `${shots}/channels-${profile}-dialog.png` });

		await dialog.getByRole('textbox', { name: 'Name' }).fill(`Ridge ${profile}`);
		await dialog.getByRole('button', { name: 'Create channel' }).click();
		await expect(page).toHaveURL(/\/projects\/[^/]+$/);
		await expect(page.getByRole('heading', { name: `Ridge ${profile}` })).toBeVisible();
	});
}

test('search narrows the list by name', async ({ browser }) => {
	const page = await signIn(browser, profiles.desktop);
	await page.goto('/projects', { waitUntil: 'networkidle' });
	await page.getByRole('searchbox', { name: 'Search channels' }).fill('zzz');
	await expect(page.getByText('No channels found.')).toBeVisible();
	await page.getByRole('searchbox', { name: 'Search channels' }).fill('trail');
	await expect(
		page.getByRole('main').getByRole('link', { name: new RegExp(project.name) })
	).toBeVisible();
});

test("the sidebar's New channel opens the dialog", async ({ browser }) => {
	const page = await signIn(browser, profiles.desktop);
	await page.goto('/home', { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'New channel' }).click();
	await expect(page.getByRole('dialog', { name: 'New channel' })).toBeVisible();
});

test("the sidebar's New channel opens the dialog from the Channels page, and a reload keeps it shut", async ({
	browser
}) => {
	const page = await signIn(browser, profiles.desktop);
	await page.goto('/projects', { waitUntil: 'networkidle' });
	await page.getByRole('link', { name: 'New channel' }).click();
	await expect(page.getByRole('dialog', { name: 'New channel' })).toBeVisible();
	await expect(page).toHaveURL(/\/projects$/);
	await page.reload({ waitUntil: 'networkidle' });
	await expect(page.getByRole('dialog')).toHaveCount(0);
});
