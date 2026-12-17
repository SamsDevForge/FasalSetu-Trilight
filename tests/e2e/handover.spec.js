import { test, expect } from '@playwright/test';
import { signIn } from './session';
test('Installer maps a plot and hands a hardware-free farm to a grower', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/install');
  await page.getByText('1 · Create a farm').click();
  await page.getByLabel('Farm name').fill('Tulsi Farm');
  await page.getByLabel('Village or town').fill('Satara');
  await page.getByRole('button', { name: 'Create farm' }).click();
  await expect(page.getByRole('heading', { name: 'Tulsi Farm' })).toBeVisible();
  await page.getByLabel('Area name').fill('Riverside');
  await page.getByLabel('Landmark or boundaries').fill('Along the river');
  await page.getByText('Add area').click();
  await expect(
    page.getByText('Riverside', { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByText('Create handover code').click();
  const code = await page.locator('.secret code').innerText();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByText('I have a handover code').click();
  await page.getByLabel('Login').fill('grower');
  await page.getByLabel('Password').fill('testing-only-345');
  await page.getByLabel('Handover code').fill(code);
  await page.getByText('Connect farm', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tulsi Farm' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Installer' })).toHaveCount(0);
  await expect(page.getByText('Riverside', { exact: true })).toBeVisible();
});
