// The look (design and brightness) belongs to HSF: this file gives it DAC's names and brings over what DAC v0.3.3 and earlier had saved.
import * as HN from '../../public/hn/dist/hn-foundation.esm.js';

/** The same values stand in index.html (hn-boot.js, before the first paint); tests/unit/shell.test.ts compares them.
 *  `dac.theme` is the key DAC has always used. Who never chose a design gets the one closest to DAC so far: the menu with its names. */
export const LOOK: HN.LookOptions = { prefix: 'dac', design: 'classic', skins: '/hn/dist/skins/{}.css' };

/** The folded menu of v0.3.3 (`dac.collapsed`) under the frame's own key, once. The old key stays, for whoever goes back to the older version. */
export function keepFolded(store: Pick<Storage, 'getItem' | 'setItem'>) {
  try { if (store.getItem('dac.nav') === null && store.getItem('dac.collapsed') === '1') store.setItem('dac.nav', JSON.stringify('rail')); } catch { /* storage blocked: nothing was saved either */ }
}
export function startLook() { try { keepFolded(localStorage); } catch { /* blocked */ } HN.initLook(LOOK); }
