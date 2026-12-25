// The menu of the frame (HSF): the pages by group, their icons, and what is said beside a page that needs Docker.
import type * as HN from '../../public/hn/dist/hn-foundation.esm.js';
import * as layoutDashboard from 'lucide-react/icons/layout-dashboard';
import * as download from 'lucide-react/icons/download';
import * as graduationCap from 'lucide-react/icons/graduation-cap';
import * as network from 'lucide-react/icons/network';
import * as box from 'lucide-react/icons/box';
import * as layers from 'lucide-react/icons/layers';
import * as share2 from 'lucide-react/icons/share-2';
import * as hardDrive from 'lucide-react/icons/hard-drive';
import * as library from 'lucide-react/icons/library';
import * as fileCode from 'lucide-react/icons/file-code-corner';
import * as hammer from 'lucide-react/icons/hammer';
import * as boxes from 'lucide-react/icons/boxes';
import * as layoutTemplate from 'lucide-react/icons/layout-template';
import * as squareTerminal from 'lucide-react/icons/square-terminal';
import * as activity from 'lucide-react/icons/activity';
import * as lifeBuoy from 'lucide-react/icons/life-buoy';
import * as shieldCheck from 'lucide-react/icons/shield-check';
import * as bookOpen from 'lucide-react/icons/book-open';
import * as history from 'lucide-react/icons/rotate-ccw-clock';
import * as settings from 'lucide-react/icons/settings';
import * as badgeCheck from 'lucide-react/icons/badge-check';
import * as info from 'lucide-react/icons/info';

type Shape = [tag: string, attributes: Record<string, string>];
/** The lines of a lucide icon, without React: the frame draws its own elements. tests/unit/shell.test.ts notices when lucide moves them. */
export const shapes = (icon: unknown): Shape[] => (icon as { __iconData: { node: Shape[] } }).__iconData.node;
const draw = (icon: unknown) => () => {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: 'hn-i', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const [tag, attributes] of shapes(icon)) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attributes)) if (k !== 'key') e.setAttribute(k, v); svg.append(e); }
  return svg;
};

/** `docker`: the page shows nothing without a running Engine (it still opens, and says so). */
export const MENU: { id: string; icon: unknown; pages: { id: string; icon: unknown; docker?: boolean }[] }[] = [
  { id: 'start', icon: layoutDashboard, pages: [{ id: 'dashboard', icon: layoutDashboard }, { id: 'install', icon: download }, { id: 'easy', icon: graduationCap }] },
  { id: 'understand', icon: network, pages: [{ id: 'architecture', icon: network }] },
  { id: 'operate', icon: box, pages: [{ id: 'containers', icon: box, docker: true }, { id: 'images', icon: layers, docker: true }, { id: 'networks', icon: share2, docker: true }, { id: 'volumes', icon: hardDrive, docker: true }, { id: 'registry', icon: library }] },
  { id: 'develop', icon: fileCode, pages: [{ id: 'dockerfile', icon: fileCode }, { id: 'build', icon: hammer, docker: true }, { id: 'compose', icon: boxes }, { id: 'templates', icon: layoutTemplate }] },
  { id: 'observe', icon: activity, pages: [{ id: 'terminal', icon: squareTerminal, docker: true }, { id: 'monitoring', icon: activity, docker: true }, { id: 'troubleshooting', icon: lifeBuoy }] },
  { id: 'manage', icon: shieldCheck, pages: [{ id: 'engine', icon: shieldCheck }] },
  { id: 'learn', icon: bookOpen, pages: [{ id: 'learn', icon: bookOpen }] },
  { id: 'etc', icon: settings, pages: [{ id: 'history', icon: history }, { id: 'settings', icon: settings }, { id: 'trust', icon: badgeCheck }, { id: 'about', icon: info }] },
];
export const PAGE_IDS = MENU.flatMap((g) => g.pages.map((p) => p.id));
export const needsDocker = (id: string) => MENU.some((g) => g.pages.some((p) => p.id === id && p.docker));

export const navOf = (t: (key: string) => string): HN.NavSection[] => MENU.map((g) => ({
  id: `g-${g.id}`, label: t(`grp.${g.id}`), icon: draw(g.icon), items: g.pages.map((p) => ({ id: p.id, label: t(`nav.${p.id}`), href: `#/${p.id}`, icon: draw(p.icon) })),
}));

/** Beside the entries: progress of the course, and why a page that needs Docker is empty for now. */
export function badgesOf(t: (key: string) => string, progress: { done: number; total: number } | null | undefined, engine: string | undefined): Record<string, string | null> {
  const why = engine === 'not-installed' ? 'need.install' : engine === 'stopped' ? 'need.start' : engine === 'no-permission' ? 'need.permission' : '';
  return { easy: progress ? `${progress.done}/${progress.total}` : null, ...Object.fromEntries(PAGE_IDS.filter(needsDocker).map((id) => [id, why ? t(why) : null])) };
}
