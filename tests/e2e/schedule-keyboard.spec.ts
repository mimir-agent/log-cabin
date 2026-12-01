import { expect, test } from '@playwright/test';
import { baseURL, people, project } from './fixtures.ts';

// 390x328 stands in for a phone with the soft keyboard open.
test.use({ viewport: { width: 390, height: 328 }, isMobile: true, hasTouch: true });

test('the Schedule button stays inside the visible area on a short phone screen', async ({
	context,
	page
}) => {
	await context.addCookies([{ name: 'campfire_session', value: people.ada.token, url: baseURL }]);
	await page.goto(`/calls/scheduled/new?place=project:${project.id}`, { waitUntil: 'networkidle' });
	const box = await page.getByRole('button', { name: 'Schedule', exact: true }).boundingBox();
	expect(box).not.toBeNull();
	expect(box!.y + box!.height).toBeLessThanOrEqual(328);
});
