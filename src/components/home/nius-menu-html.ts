// Build-time render of the catalog web component (public/js/nius-menu.js) for a declarative shadow
// root: the page's HTML carries the very markup the component draws, so the menu is visible text
// without JavaScript (crawlers that do not run scripts, slow connections) and is in place before the
// script loads. The component's own render() runs here in a bare `vm` context; only the parts that
// need a browser (event listeners, cart button sync) are skipped. When the script loads,
// attachShadow() takes over the declarative root and the component draws the same markup again.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

export type NiusMenuSection = 'menu' | 'packages' | 'subscription';

interface NiusMenuElement {
  shadowRoot: { innerHTML: string };
  attachListeners: () => void;
  syncCartButtons: () => void;
  connectedCallback: () => void;
}

const attributes = new WeakMap<object, Record<string, string>>();
const cache = new Map<string, string>();
let NiusMenu: (new () => NiusMenuElement) | undefined;

function loadComponent(): new () => NiusMenuElement {
  if (NiusMenu) return NiusMenu;
  const source = readFileSync(join(process.cwd(), 'public/js/nius-menu.js'), 'utf8');
  const context = vm.createContext({
    HTMLElement: class {
      shadowRoot: { innerHTML: string } | null = null;
      attachShadow() {
        this.shadowRoot = { innerHTML: '' };
        return this.shadowRoot;
      }
      getAttribute(name: string) {
        return attributes.get(this)?.[name] ?? null;
      }
    },
    customElements: {
      define(name: string, constructor: new () => NiusMenuElement) {
        if (name === 'nius-menu') NiusMenu = constructor;
      },
    },
  });
  vm.runInContext(source, context, { filename: 'nius-menu.js' });
  if (!NiusMenu) throw new Error('public/js/nius-menu.js did not define <nius-menu>');
  return NiusMenu;
}

/** The shadow root markup of `<nius-menu section={section} locale={lang} cart-codes="[]">`. */
export function niusMenuShadowHtml(section: NiusMenuSection, lang: string): string {
  const key = `${section}:${lang}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  const Component = loadComponent();
  const element = new Component();
  attributes.set(element, { section, locale: lang, 'cart-codes': '[]' });
  element.attachListeners = () => {};
  element.syncCartButtons = () => {};
  element.connectedCallback();

  const html = element.shadowRoot.innerHTML.trim();
  if (!html.includes('nius-root')) throw new Error(`<nius-menu section="${section}"> rendered no markup`);
  cache.set(key, html);
  return html;
}
