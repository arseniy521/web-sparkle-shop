import type { Page } from '@playwright/test';
import cs from '../../src/i18n/locales/cs.json' with { type: 'json' };
import stubData from '../fixtures/api/stub-data.json' with { type: 'json' };
import { captureAmplitude, events, type AmplitudeCapture } from '../fixtures/amplitude.ts';
import { installApiStub } from '../fixtures/api-stub.ts';
import { captureGa } from '../fixtures/google.ts';
import { expect, test } from '../fixtures/network-guard.ts';
import { E2E_ORIGIN } from '../fixtures/servers.ts';

// The service catalog (public/js/nius-menu.js) on the home page: the details dialog of a service in
// the cart, boosters, category tabs, the bundle and membership links, labels in another language.
const HOME = '/';
const [LITE] = stubData.services;

async function prepare(page: Page): Promise<AmplitudeCapture> {
  await page.context().addCookies([{ name: 'nius_consent', value: 'accepted', url: E2E_ORIGIN }]);
  const amplitude = await captureAmplitude(page);
  await captureGa(page);
  await installApiStub(page);
  await page.route('https://www.google.com/maps/**', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  return amplitude;
}

const card = (page: Page, code = LITE.code) =>
  page.locator(`nius-menu[section="menu"] [data-cart-control][data-code="${code}"]`);
const counter = (page: Page) => page.locator('[data-open-cart="header"] [data-cart-count]');
const details = (page: Page, name: string) => page.getByRole('dialog', { name });
const orderForm = (page: Page) => page.getByRole('dialog', { name: cs.onboarding.dialogTitle });

test('Details of a service already in the cart', async ({ page }) => {
  await prepare(page);
  await page.goto(HOME);
  await card(page).locator('[data-quick-add]').click();
  await expect(counter(page)).toHaveText('1');

  await page.getByRole('button', { name: 'Detail: Immunity Lite' }).click();
  const dialog = details(page, 'Immunity Lite');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Celkem')).toBeHidden();
  await expect(dialog.getByText('Přidáním do košíku nevytváříte objednávku')).toBeHidden();

  await dialog.getByRole('button', { name: 'Přejít do košíku →' }).click();
  await expect(dialog).toBeHidden();
  await expect(orderForm(page)).toBeVisible();
});

test('Boosters in the details dialog', async ({ page }) => {
  const amplitude = await prepare(page);
  await page.goto(HOME);

  await page.getByRole('button', { name: 'Detail: Immunity Lite' }).click();
  const dialog = details(page, 'Immunity Lite');
  await dialog.getByText('Přidat booster').click();
  const vitaminD = dialog.getByRole('button', { name: /Vitamín D shot/ });
  await vitaminD.click();
  await expect(vitaminD).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('[data-total]')).toHaveText(/^3\s750$/);
  await vitaminD.click();
  await expect(vitaminD).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog.locator('[data-total]')).toHaveText(/^2\s900$/);
  await vitaminD.click();

  await dialog.getByRole('button', { name: 'Přidat do košíku' }).click();
  await expect(dialog).toBeHidden();
  await expect(counter(page)).toHaveText('2');
  await expect
    .poll(() => events(amplitude, 'cart_service_added'))
    .toEqual([
      expect.objectContaining({ service_code: LITE.code, source: 'service_modal', is_addon: false }),
      expect.objectContaining({ service_code: 'vitamin_d_shot', source: 'service_modal', is_addon: true }),
    ]);

  // Opened again: the drip and the booster are in the cart, another booster can still be added.
  await page.getByRole('button', { name: 'Detail: Immunity Lite' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByText('Přidat booster').click();
  await expect(vitaminD).toBeDisabled();
  await expect(vitaminD).toContainText('V košíku');
  await expect(dialog.getByRole('button', { name: 'Přejít do košíku →' })).toBeVisible();
  await expect(dialog.getByText('Celkem')).toBeHidden();

  const b12 = dialog.getByRole('button', { name: /B12 shot/ });
  await b12.click();
  await expect(dialog.getByText('Celkem')).toBeVisible();
  await expect(dialog.locator('[data-total]')).toHaveText('650');
  await dialog.getByRole('button', { name: 'Přidat vybrané' }).click();
  await expect(counter(page)).toHaveText('3');
});

test('The details dialog closes from outside and gives the focus back', async ({ page }) => {
  await prepare(page);
  await page.goto(HOME);
  const info = page.getByRole('button', { name: 'Detail: Pure Hydrate' });
  await info.click();
  await expect(details(page, 'Pure Hydrate')).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

  await page.mouse.click(5, 5);
  await expect(details(page, 'Pure Hydrate')).toBeHidden();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  await expect(info).toBeFocused();

  await info.click();
  await details(page, 'Pure Hydrate').getByRole('button', { name: 'Zavřít' }).click();
  await expect(details(page, 'Pure Hydrate')).toBeHidden();
});

test('Category tabs filter the catalog', async ({ page }) => {
  await prepare(page);
  await page.goto(HOME);
  const cards = page.locator('nius-menu[section="menu"] .drip-card');
  await expect(cards.filter({ visible: true })).toHaveCount(15);

  await page.locator('nius-menu[section="menu"] .cat-tab', { hasText: 'Železo' }).click();
  await expect(cards.filter({ visible: true })).toHaveCount(2);
  await expect(cards.filter({ visible: true }).first()).toContainText('Standard Iron');

  await page.locator('nius-menu[section="menu"] .cat-tab', { hasText: 'Vše' }).click();
  await expect(cards.filter({ visible: true })).toHaveCount(15);
});

test('Bundle and membership links are tracked', async ({ page, context }) => {
  const amplitude = await prepare(page);
  // The links open WhatsApp in a new tab: answered here, never by the network.
  await context.route('https://wa.me/**', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(HOME);

  await page.locator('#bundles .pkg-cta').first().click();
  await page.locator('#membership .sub-plan-cta').first().click();
  await expect
    .poll(() => events(amplitude, 'cta_clicked').map((e) => [e.cta, e.source]))
    .toEqual([
      ['whatsapp', 'package_card'],
      ['whatsapp', 'subscription_card'],
    ]);
});

test('The catalog in English', async ({ page }) => {
  await prepare(page);
  await page.goto('/en/');
  await expect(card(page).locator('[data-quick-add]')).toHaveText('Add to cart');
  await card(page).locator('[data-quick-add]').click();
  await expect(card(page).getByRole('button', { name: 'Remove from cart: Immunity Lite' })).toBeVisible();
  await card(page).getByRole('button', { name: 'Increase quantity: Immunity Lite' }).click();
  await expect(card(page).getByRole('button', { name: 'Decrease quantity: Immunity Lite' })).toBeVisible();
  await expect(card(page).locator('.cart-count')).toHaveText('2');

  await page.getByRole('button', { name: 'Details: Immunity Lite' }).click();
  const dialog = details(page, 'Immunity Lite');
  await expect(dialog).toContainText("What's inside");
  await expect(dialog.getByRole('button', { name: 'View cart →' })).toBeVisible();
});
