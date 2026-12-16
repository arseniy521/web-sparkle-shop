import { describe, expect, it } from 'vitest';
import { IV_DRIP_OFFERS } from '@/data/dripPrices.ts';
import { NIUS_CATEGORIES, renderNiusMenu } from './nius-menu-render.js';
import { niusMenuShadowHtml } from './nius-menu-html.ts';

// The catalog of nius-menu-render.js: 12 drips and shots, 3 nursing visits.
const MENU_SERVICES = 15;
const cards = (html: string) => html.match(/<article class="drip-card/g)?.length ?? 0;

describe('niusMenuShadowHtml', () => {
  it.each(['cs', 'en', 'ru', 'uk'])('renders the whole catalog with its styles for %s', (lang) => {
    const html = niusMenuShadowHtml('menu', lang);
    expect(html.startsWith('<style>')).toBe(true);
    expect(html).toContain('<h2 class="sh-title">');
    expect(cards(html)).toBe(MENU_SERVICES);
    // Nothing in the cart at build time: every card offers the quick add.
    expect(html.match(/data-quick-add/g)).toHaveLength(MENU_SERVICES);
  });

  it('keeps special characters in service names as text and in cart attributes', () => {
    const drip = NIUS_CATEGORIES.immunity.drips[0];
    const original = drip.name;
    const name = 'IV <em>test</em> & "more"';
    const container = document.createElement('div');
    try {
      drip.name = name;
      container.innerHTML = renderNiusMenu('menu', 'en');
    } finally {
      drip.name = original;
    }
    expect(container.querySelector('.drip-name')?.textContent).toBe(name);
    expect(container.querySelector('.modal-name')?.textContent).toBe(name);
    expect(container.querySelector('[data-cart-control]')?.getAttribute('data-name')).toBe(name);
    expect(container.querySelector('[data-quick-add]')?.getAttribute('aria-label')).toContain(name);
    expect(container.querySelector('.sh-title em')).not.toBeNull();
  });

  it('shows every drip price of the landing page', () => {
    const html = niusMenuShadowHtml('menu', 'en');
    for (const drip of IV_DRIP_OFFERS) {
      expect(html, drip.name).toContain(`data-code="${drip.code}"`);
      expect(html, drip.name).toContain(`drip-price">${drip.priceCzk.toLocaleString('cs-CZ')}<small>`);
    }
  });

  it('carries the details of every service in a closed dialog', () => {
    const html = niusMenuShadowHtml('menu', 'cs');
    expect(html.match(/<dialog class="modal-content" data-modal data-modal-for=/g)).toHaveLength(MENU_SERVICES);
    expect(html).not.toMatch(/<dialog[^>]* open/);
    expect(html).toContain('<div class="detail-col-label">Co obsahuje</div>');
    expect(html).toContain('<div class="ing-row">Fyziologický roztok</div>');
    expect(html).toContain('<strong>Vhodné pro</strong>');
    // Unique dialog titles.
    const titles = html.match(/id="service-modal-title-[\w-]+"/g) ?? [];
    expect(new Set(titles).size).toBe(MENU_SERVICES);
  });

  it('carries the hooks public/js/nius-menu.js wires', () => {
    const html = niusMenuShadowHtml('menu', 'cs');
    const labels = JSON.parse(html.match(/data-labels="([^"]*)"/)![1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    expect(labels).toMatchObject({ quickAdd: 'Do košíku', viewCart: 'Přejít do košíku', addSelected: 'Přidat vybrané' });
    expect(Object.values(labels).every((value) => typeof value === 'string' && value)).toBe(true);
    expect(html).toContain('data-modal-for="immunity-0" data-code="immunity_lite" data-price="2900"');
    expect(html).toMatch(/class="upsell-chip" aria-pressed="false" data-shot="vitd" data-code="vitamin_d_shot" data-price="850"/);
    expect(niusMenuShadowHtml('packages', 'cs')).not.toContain('data-labels');
  });

  it('is in the language of the page', () => {
    expect(niusMenuShadowHtml('menu', 'cs')).toContain('Pooperační převaz');
    expect(niusMenuShadowHtml('menu', 'en')).toContain('Post-Op Wound Dressing');
    expect(niusMenuShadowHtml('menu', 'en')).not.toContain('Pooperační převaz');
  });

  it('renders the bundles and NIUS+ sections, without the catalog', () => {
    const packages = niusMenuShadowHtml('packages', 'cs');
    expect(packages).toContain('Balíček 5 + 1');
    expect(packages).toContain('Balíček 10 + 2');
    expect(cards(packages)).toBe(0);

    const subscription = niusMenuShadowHtml('subscription', 'cs');
    expect(subscription).toContain('Předplatné NIUS+');
    expect(subscription).toContain('Kč / měsíc');
    expect(cards(subscription)).toBe(0);
  });
});
