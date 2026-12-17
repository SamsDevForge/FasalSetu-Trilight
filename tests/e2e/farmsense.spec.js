import { test, expect } from '@playwright/test';
import { signIn } from './session';
test('Mobile farm overview, controller acknowledgement, flow and stale stop', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/dashboard');
  await expect(page.getByText('Check Mango orchard')).toBeVisible();
  await page.screenshot({ path: 'test-results/phone.png', fullPage: true });
  await page.getByLabel('Choose an area').selectOption('east');
  await page.getByRole('button', { name: /Well pump · controller/ }).click();
  await expect(
    page.getByText('Never reported', { exact: true }).first(),
  ).toBeVisible();
  let sequence = 0;
  const send = async (extra = {}) => {
    const r = await request.post('http://127.0.0.1:8001/telemetry', {
      headers: { authorization: 'Bearer test-device-only' },
      data: {
        device_id: 'P1',
        boot_id: 'browser',
        sequence: ++sequence,
        uptime_ms: 1000 * sequence,
        moisture: 0,
        control_mode: 'off',
        rain_detected: false,
        irrigation_active: false,
        ...extra,
      },
    });
    expect(r.ok()).toBeTruthy();
    return (await r.json()).command;
  };
  await send();
  const start = page.getByRole('button', { name: 'Start 60 s' });
  await expect(start).toBeEnabled();
  page.on('dialog', (d) => d.accept());
  await start.click();
  await expect(page.getByText('Start · Queued')).toBeVisible();
  const c = await send();
  expect(c.mode).toBe('remote_on');
  await send({
    applied_command_id: c.command_id,
    control_mode: 'remote_on',
    irrigation_active: true,
    flow_lpm: 0,
  });
  await expect(
    page.getByText('0 L/min', { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('Last known values · old')).toBeVisible({
    timeout: 17000,
  });
  await expect(start).toBeDisabled();
  await page.getByRole('button', { name: 'Send Stop' }).click();
  await expect(page.getByText('Stop · Queued')).toBeVisible();
  await expect(
    page.getByText('Stop unconfirmed. Check the pump on site.').first(),
  ).toBeVisible();
  expect((await send()).mode).toBe('off');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test('Manual soil test, crop and checklist survive reload', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/crop');
  await page
    .getByRole('combobox', { name: 'Plot', exact: true })
    .selectOption('west');
  await page
    .getByRole('combobox', { name: 'Crop', exact: true })
    .selectOption('Onion');
  await page.getByLabel('Actual planting date').fill('2025-02-21');
  await page.getByText('Save planting').click();
  await page.getByLabel('Growth stage').selectOption('Bulb growth');
  await page.getByText('Confirm stage').click();
  await expect(page.getByText(/Today · Compare bulb/)).toBeVisible();
  await page.getByLabel(/Walk the plot/).check();
  await page.getByText('Record a soil test').click();
  await page
    .getByRole('combobox', { name: 'N', exact: true })
    .selectOption('low');
  await page.getByText('Save test').click();
  await expect(page.getByText(/N low/)).toBeVisible();
  await page.reload();
  await page
    .getByRole('combobox', { name: 'Plot', exact: true })
    .selectOption('west');
  await expect(page.getByText(/Today · Compare bulb/)).toBeVisible();
  await expect(page.getByLabel(/Walk the plot/)).toBeChecked();
  await expect(page.getByText(/N low/)).toBeVisible();
});
