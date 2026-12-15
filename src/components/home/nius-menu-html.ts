// Build-time markup of the service catalog (nius-menu-render.js) for a declarative shadow root of
// <nius-menu>: the menu, the bundles and NIUS+ are visible HTML in the page's language without
// JavaScript. public/js/nius-menu.js only wires the buttons of this markup.
import { renderNiusMenu } from './nius-menu-render.js';

export type NiusMenuSection = 'menu' | 'packages' | 'subscription';

const cache = new Map<string, string>();

/** The shadow root markup of `<nius-menu section={section} locale={lang}>` with an empty cart. */
export function niusMenuShadowHtml(section: NiusMenuSection, lang: string): string {
  const key = `${section}:${lang}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const html: string = renderNiusMenu(section, lang);
  if (!html.includes('nius-root')) throw new Error(`<nius-menu section="${section}"> rendered no markup`);
  cache.set(key, html);
  return html;
}
