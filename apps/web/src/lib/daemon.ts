/** What applying daemon.json does to the containers that run now. `now` = live-restore of the running Engine (null: not known), `next` = the new file. The
 *  Engine that is stopped decides too: turning live-restore on does not yet save the containers from the restart that turns it on. */
export function restartNote(now: boolean | null, next: boolean) {
  if (now && next) return 'live-restore가 켜져 있어 실행 중인 컨테이너는 계속 실행됩니다.';
  return `실행 중인 컨테이너는 멈춥니다. 재시작 정책(always, unless-stopped)이 있는 것만 다시 켜지고, 없는 것은 꺼진 채로 남습니다.${next ? ' live-restore는 다음 재시작부터 컨테이너를 지킵니다.' : ''}`;
}
