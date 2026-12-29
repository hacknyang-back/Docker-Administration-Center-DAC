// The confirm window names what its button does (v0.4.1): "삭제 실행" stood on the button that restores a volume and on the one that stops Docker.
import { describe, expect, it } from 'vitest';
import { actionList, ACTIONS, confirmWords } from '../../packages/actions/registry.ts';

const w = (id: string, a = {}) => confirmWords(ACTIONS[id], a);
describe('the confirm window', () => {
  it('says "delete" only where something is deleted', () => {
    expect(w('volume.restore').run.ko).toBe('복원 실행'); expect(w('volume.restore').badge.ko).toMatch(/덮어/);
    expect(w('service.stop').run.ko).toBe('중지 실행'); expect(w('service.disable').run.ko).toMatch(/끄기/);
    for (const id of ['volume.restore', 'service.stop', 'service.disable']) { expect(w(id).run.ko).not.toMatch(/삭제/); expect(w(id).run.en).not.toMatch(/delete/i); expect(w(id).badge.ko).not.toMatch(/삭제/); }
    for (const id of ['container.remove', 'image.remove', 'network.remove', 'volume.remove', 'uninstall.data']) expect(w(id).run.ko).toBe('삭제 실행');
    for (const a of actionList.filter((x) => /\.prune$|^lab\.cleanup$/.test(x.id))) expect(w(a.id).run.ko).toBe('정리 실행');
    expect(w('uninstall.purge').badge.ko).toMatch(/데이터는 남음/);
  });
  it('down without --volumes keeps the volumes, and says so', () => {
    expect(w('compose.down').badge.ko).toMatch(/볼륨은 남음/); expect(w('compose.down').impact.join()).not.toMatch(/volume/i);
    expect(w('compose.down', { volumes: true }).badge.ko).toMatch(/데이터 삭제/); expect(w('compose.down', { volumes: true }).impact.join()).toMatch(/volume/i);
  });
  it('the lab cleanup keeps named volumes unless asked, but deletes the anonymous ones (rm -v), and says both', () => {
    const o = w('lab.cleanup'); expect(o.badge.ko).toMatch(/이름 있는 볼륨은 남음/); expect(o.badge.ko).toMatch(/익명 볼륨.*삭제/); expect(o.badge.en).toMatch(/anonymous/); expect(o.impact.join()).toMatch(/anonymous volumes/);
    expect(w('lab.cleanup', { volumes: true }).badge.ko).toMatch(/데이터 삭제/); expect(w('lab.cleanup', { volumes: true }).impact.join()).toMatch(/volume/i);
  });
  it('an action that destroys nothing is just run', () => { expect(w('container.run').run.ko).toBe('실행'); expect(w('daemon.apply').run.ko).toBe('실행'); });
});
