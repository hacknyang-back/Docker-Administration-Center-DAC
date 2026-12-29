// Docker's disk use as `docker system df` counts it. Adding up the sizes of images is wrong: layers they share would be counted once per image.
/** null = not known. */
export interface Use { count: number | null; size: number | null; reclaim: number | null }
const num = (x: unknown) => (typeof x === 'number' && x >= 0 ? x : null); // the Engine says -1 for "not computed"
const sum = (xs: (number | null)[]) => xs.reduce<number | null>((a, x) => (a === null || x === null ? null : a + x), 0);
const NONE: Use = { count: null, size: null, reclaim: null };

export function diskUse(df: any): { images: Use; containers: Use; volumes: Use; cache: Use } {
  /** API 1.52 and later: the Engine's own totals. It leaves out a number that is 0. */
  const own = (u: any): Use | null => (u && typeof u === 'object' ? { count: num(u.TotalCount ?? 0), size: num(u.TotalSize ?? 0), reclaim: num(u.Reclaimable ?? 0) } : null);
  const list = (xs: any, f: (xs: any[]) => Omit<Use, 'count'>): Use => (Array.isArray(xs) ? { count: xs.length, ...f(xs) } : NONE);
  return {
    images: own(df?.ImageUsage) ?? list(df?.Images, (xs) => {
      // freed is what no image in use needs: a layer that two images share goes only with the last of them
      const size = num(df.LayersSize), used = sum(xs.filter((i) => i.Containers !== 0).map((i) => { const s = num(i.Size), shared = num(i.SharedSize); return s === null || shared === null ? null : s - shared; }));
      return { size, reclaim: size === null || used === null ? null : Math.max(0, size - used) };
    }),
    // a container that wrote nothing has no SizeRw
    containers: own(df?.ContainerUsage) ?? list(df?.Containers, (xs) => ({ size: sum(xs.map((c) => num(c.SizeRw ?? 0))), reclaim: sum(xs.filter((c) => !['running', 'paused', 'restarting'].includes(c.State)).map((c) => num(c.SizeRw ?? 0))) })),
    volumes: own(df?.VolumeUsage) ?? list(df?.Volumes, (xs) => ({ size: sum(xs.map((v) => num(v.UsageData?.Size))), reclaim: sum(xs.filter((v) => !v.UsageData?.RefCount).map((v) => num(v.UsageData?.Size))) })),
    cache: own(df?.BuildCacheUsage) ?? list(df?.BuildCache, (all) => { const xs = all.filter((b) => !b.Shared); return { size: sum(xs.map((b) => num(b.Size))), reclaim: sum(xs.filter((b) => !b.InUse).map((b) => num(b.Size))) }; }),
  };
}
/** Units of 1000 and four digits, as `docker system df` prints them. DAC's fmtBytes counts in 1024: the same value would look like another one. */
export const fmtDocker = (b: number | null): string | null => {
  if (b === null) return null;
  const u = ['B', 'kB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1000 && i < u.length - 1) { b /= 1000; i++; }
  return `${+b.toPrecision(4)} ${u[i]}`;
};
