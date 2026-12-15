import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { niusMenuShadowHtml } from './nius-menu-html.ts';

// public/js/nius-menu.js in a browser without declarative shadow DOM (jsdom parses the template as a
// plain child): the script attaches the built markup itself, then wires it.
beforeAll(() => {
  new Function(readFileSync(join(process.cwd(), 'public/js/nius-menu.js'), 'utf8'))();
});

function mount(lang = 'cs') {
  document.body.innerHTML = `<nius-menu section="menu" locale="${lang}" cart-codes="[]"><template shadowrootmode="open">${niusMenuShadowHtml('menu', lang)}</template></nius-menu>`;
  const menu = document.querySelector('nius-menu')!;
  return { menu, root: menu.shadowRoot! };
}

const control = (root: ShadowRoot, code: string) => root.querySelector<HTMLElement>(`[data-cart-control][data-code="${code}"]`)!;

describe('public/js/nius-menu.js', () => {
  it('attaches the built markup when the browser left the template in place', () => {
    const { menu, root } = mount();
    expect(menu.querySelector('template')).toBeNull();
    expect(root.querySelectorAll('.drip-card')).toHaveLength(15);
    expect(root.querySelectorAll('[data-modal]')).toHaveLength(15);
  });

  it('reports a quick add and redraws the control from cart-codes', () => {
    const { menu, root } = mount();
    const added: unknown[] = [];
    const listener = (event: Event) => added.push((event as CustomEvent).detail);
    window.addEventListener('nius:add-to-cart', listener);
    control(root, 'immunity_lite').querySelector<HTMLButtonElement>('[data-quick-add]')!.click();
    window.removeEventListener('nius:add-to-cart', listener);
    expect(added).toEqual([{ code: 'immunity_lite', source: 'service_catalog', boosterCodes: [] }]);

    menu.setAttribute('cart-codes', JSON.stringify(['immunity_lite', 'immunity_lite']));
    expect(control(root, 'immunity_lite').querySelector('.cart-count')!.textContent).toBe('2');
    expect(control(root, 'immunity_lite').querySelector('[data-quantity-action="decrease"]')!.getAttribute('aria-label'))
      .toBe('Snížit množství: Immunity Lite');
    menu.setAttribute('cart-codes', '[]');
    expect(control(root, 'immunity_lite').querySelector('[data-quick-add]')!.textContent).toBe('Do košíku');
  });

  it('filters the catalog by category', () => {
    const { root } = mount('en');
    root.querySelector<HTMLButtonElement>('.cat-tab[data-filter="iron"]')!.click();
    const shown = [...root.querySelectorAll<HTMLElement>('.cat-block')].filter((block) => !block.hidden);
    expect(shown.map((block) => block.dataset.cat)).toEqual(['iron']);
  });
});
