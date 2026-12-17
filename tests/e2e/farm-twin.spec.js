import { expect, test } from '@playwright/test';
import { signIn } from './session';
test.beforeEach(async ({ page }) => {
  await signIn(page);
});

const loadingTimeout = { timeout: 20000 };

for (const [route, selector] of [
  ['/', '.landing-visual'],
  ['/dashboard', '.dft-viewport'],
]) {
  test(`farm twin contains a failed WebGL renderer on ${route}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith('webgl')
          ? null
          : getContext.call(this, type, ...args);
      };
    });
    await page.goto(route);
    const twin = page.locator(selector);
    await expect(
      twin.getByText('3D unavailable. Showing a static farm preview.'),
    ).toBeVisible(loadingTimeout);
    await expect(twin.getByRole('button', { name: 'Retry 3D' })).toBeVisible();
    await expect(page.getByText('Page unavailable')).toHaveCount(0);
  });

  test(`farm twin restores a lost graphics context on ${route}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(route);
    const twin = page.locator(selector);
    const canvas = twin.locator('canvas');
    await expect(canvas).toBeVisible(loadingTimeout);
    const losesContext = await canvas.evaluate((element) => {
      const gl = element.getContext('webgl2');
      const extension = gl?.getExtension('WEBGL_lose_context');
      if (!extension) return false;
      element.farmTestExtension = extension;
      extension.loseContext();
      return true;
    });
    test.skip(
      !losesContext,
      'The test browser does not expose WEBGL_lose_context.',
    );
    await expect(
      twin.getByText('3D paused. Showing a static farm preview.'),
    ).toBeVisible(loadingTimeout);
    await canvas.evaluate((element) =>
      element.farmTestExtension.restoreContext(),
    );
    await expect(
      twin.getByText('3D paused. Showing a static farm preview.'),
    ).toBeHidden();
    await expect(canvas).toBeVisible(loadingTimeout);
    expect(
      await canvas.evaluate((element) =>
        element.getContext('webgl2').isContextLost(),
      ),
    ).toBe(false);
  });
}
