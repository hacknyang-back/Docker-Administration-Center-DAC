// "Reclaimable" has to be what `docker system df` prints (v0.4.1). Before, DAC added up the sizes of the images: layers they share were counted once per image,
// so more could be freed than there was (402 MB of 293 MB in the class rehearsal).
import { describe, expect, it } from 'vitest';
import { diskUse, fmtDocker } from '../../apps/web/src/lib/df.ts';

describe('disk use', () => {
  it('takes the numbers of the Engine where it gives them (API 1.52); a number it leaves out is 0', () => {
    const u = diskUse({ LayersSize: 307544972, Images: [{ Size: 300e6, SharedSize: 0, Containers: 0 }], Containers: [], Volumes: [], BuildCache: [], ImageUsage: { TotalCount: 3, TotalSize: 307544972, Reclaimable: 57071783 }, ContainerUsage: {}, VolumeUsage: {}, BuildCacheUsage: {} });
    expect(u.images).toEqual({ count: 3, size: 307544972, reclaim: 57071783 }); expect(u.containers).toEqual({ count: 0, size: 0, reclaim: 0 });
  });
  it('an older Engine: what the CLI does with its lists', () => {
    const u = diskUse({ LayersSize: 1000, Images: [{ Size: 700, SharedSize: 200, Containers: 1 }, { Size: 500, SharedSize: 200, Containers: 0 }],
      Containers: [{ State: 'running', SizeRw: 5 }, { State: 'paused', SizeRw: 6 }, { State: 'exited', SizeRw: 7 }, { State: 'exited' }],
      Volumes: [{ UsageData: { Size: 10, RefCount: 1 } }, { UsageData: { Size: 20, RefCount: 0 } }], BuildCache: [{ Size: 30, InUse: true }, { Size: 40 }, { Size: 50, Shared: true }] });
    expect(u).toEqual({ images: { count: 2, size: 1000, reclaim: 500 }, containers: { count: 4, size: 18, reclaim: 7 }, volumes: { count: 2, size: 30, reclaim: 20 }, cache: { count: 3, size: 70, reclaim: 40 } });
  });
  it('is written as Docker writes it, so that the two can be compared', () => {
    expect([5242609594, 174797156, 8192, 0, 12345, 999, 1000].map(fmtDocker)).toEqual(['5.243 GB', '174.8 MB', '8.192 kB', '0 B', '12.35 kB', '999 B', '1 kB']); expect(fmtDocker(null)).toBe(null);
  });
  it('never more to free than there is', () => {
    const shared = Array.from({ length: 5 }, () => ({ Size: 100, SharedSize: 90, Containers: 0 })), u = diskUse({ LayersSize: 140, Images: shared });
    expect(u.images.reclaim).toBeLessThanOrEqual(140);
  });
  it('what is not known is null, not 0', () => {
    const u = diskUse({ LayersSize: 1000, Images: [{ Size: 700, SharedSize: -1, Containers: 1 }], Volumes: [{ UsageData: { Size: -1, RefCount: 0 } }, {}] });
    expect(u.images).toEqual({ count: 1, size: 1000, reclaim: null }); expect(u.volumes).toEqual({ count: 2, size: null, reclaim: null });
    expect(u.containers).toEqual({ count: null, size: null, reclaim: null }); expect(u.cache.reclaim).toBe(null);
  });
});
