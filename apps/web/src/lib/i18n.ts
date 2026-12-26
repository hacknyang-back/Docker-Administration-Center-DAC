// Key-based UI messages (ko default, en). Content files carry their own ko/en fields.
import { useSyncExternalStore } from 'react';

const ko = {
  'grp.start': '시작', 'grp.understand': '이해', 'grp.operate': '운영', 'grp.develop': '개발', 'grp.observe': '관측', 'grp.manage': '관리', 'grp.learn': '학습', 'grp.etc': '기타',
  'nav.dashboard': '대시보드', 'nav.install': '설치 센터', 'nav.easy': 'Easy Center', 'nav.architecture': '아키텍처', 'nav.containers': '컨테이너', 'nav.images': '이미지', 'nav.networks': '네트워크', 'nav.volumes': '볼륨', 'nav.registry': '레지스트리',
  'nav.dockerfile': 'Dockerfile Studio', 'nav.build': 'Build Center', 'nav.compose': 'Compose Studio', 'nav.templates': '프로젝트 템플릿', 'nav.terminal': '터미널 & 로그', 'nav.monitoring': '모니터링', 'nav.troubleshooting': '트러블슈팅',
  'nav.engine': 'Engine & Security', 'nav.learn': 'Learning Center', 'nav.history': '작업 기록', 'nav.settings': '설정', 'nav.trust': '보안 검증', 'nav.about': '정보',
  'st.notInstalled': 'Docker 미설치', 'st.stopped': 'Daemon 중지', 'st.noPerm': 'socket 권한 없음', 'st.ok': 'Engine 실행 중', 'st.slow': 'Engine 응답 지연', 'st.lost': '상태 확인 실패',
  'c.run': '실행', 'c.cancel': '취소', 'c.confirm': '확인', 'c.close': '닫기', 'c.copy': '복사', 'c.copied': '복사됨', 'c.refresh': '새로 고침', 'c.create': '생성', 'c.delete': '삭제', 'c.save': '저장', 'c.search': '검색', 'c.learnHere': '이 화면에서 배우기',
  'c.concept': '개념도', 'c.real': '실제 환경', 'c.cmd': '실행 명령', 'c.next': '다음', 'c.prev': '이전', 'c.play': '재생', 'c.pause': '일시정지', 'c.loading': '불러오는 중…', 'c.none': '항목 없음', 'c.details': '상세', 'c.verify': '검증',
  'needDocker.title': 'Docker 설치가 필요합니다', 'needDocker.body': '이 메뉴는 실제 Docker Engine이 필요합니다. 학습 콘텐츠와 개념 애니메이션은 지금도 볼 수 있어요.', 'needDocker.go': '설치 센터로 이동',
  'noPerm.title': 'Docker socket 접근 권한이 없습니다', 'noPerm.body': 'docker 그룹에 추가되었지만 현재 DAC 프로세스에는 아직 적용되지 않았습니다.', 'noPerm.socket': 'DAC는 이미 docker 그룹으로 실행 중인데 Docker socket이 접근을 거부합니다. socket의 소유 그룹과 권한이 바뀌었는지 확인하세요.', 'noPerm.notMember': '이 사용자는 docker 그룹이 아닙니다. 설치 센터의 docker 그룹 단계를 실행한 뒤 다시 로그인하세요.',
  'stopped.title': 'Docker Daemon이 실행 중이 아닙니다',
  'c.lang': 'English로 보기', 'c.theme': '테마', 'th.system': '시스템 설정', 'th.light': '라이트', 'th.dark': '다크',
  'c.error': '불러오지 못했습니다', 'c.retry': '다시 시도', 'c.home': 'DAC 대시보드로 이동', 'need.install': '미설치', 'need.start': '중지됨', 'need.permission': '권한 없음', 'look.design': '디자인', 'look.ember': 'Ember', 'look.classic': '클래식', 'look.arena': '아레나', 'look.dense': '한 화면',
  'hs.engine': 'Engine', 'hs.api': 'API', 'hs.compose': 'Compose', 'hs.buildx': 'Buildx', 'hs.context': 'Context', 'hs.group': 'docker 그룹', 'hs.applied': '적용됨', 'hs.relogin': '재로그인 필요', 'hs.none': '미소속', 'hs.refresh': '상태 새로 고침',
  'pal.label': '검색', 'pal.placeholder': '메뉴, 컨테이너, 이미지, 명령어, 학습 콘텐츠 검색…', 'pal.none': '결과 없음', 'pal.move': '이동', 'pal.open': '열기', 'pal.close': '닫기', 'pal.menu': '메뉴',
  'lp.refs': '공식 레퍼런스',
  'pager.range': '{a}–{b} / 전체 {n}개', 'pager.prev': '이전 페이지', 'pager.next': '다음 페이지', 'pager.size': '페이지당',
  'f.all': '전체', 'f.running': '실행 중', 'f.stopped': '중지됨', 'f.dac': 'DAC 실습', 'f.inUse': '사용 중', 'f.unused': '미사용', 'f.dangling': 'dangling', 'f.success': '성공', 'f.failed': '실패',
  'pt.dashboard': '대시보드', 'pd.dashboard': '이 VM과 Docker Engine의 지금 상태를 실제 데이터로 보여줍니다.',
  'pt.install': '설치 센터', 'pd.install': 'Docker 공식 문서의 Ubuntu 설치 절차를 그대로 실행하고, 각 단계를 배우며, 설치 후 엔진을 관리합니다.',
  'pt.easy': 'Easy Center', 'pd.easy': '설치부터 3-Tier 배포까지, 하나의 프로젝트를 이어 가며 Docker를 직접 체험합니다. 완료 여부는 실제 Docker 상태로 판정해요.',
  'pt.architecture': 'Docker 아키텍처', 'pd.architecture': '개념도로 구조를 익히고, 실제 구성 탭에서 지금 이 VM의 값을, 흐름 탭에서 명령 하나가 지나가는 길을 확인하세요.',
  'pt.containers': '컨테이너', 'pd.containers': '실행 중인 프로세스와 그 격리 환경. 모든 버튼은 실제 docker 명령(Engine API)으로 실행됩니다.',
  'pt.images': '이미지', 'pd.images': '컨테이너의 설계도. 읽기 전용 레이어가 쌓인 묶음이며, 같은 레이어는 여러 이미지가 공유합니다.',
  'pt.networks': '네트워크', 'pd.networks': '컨테이너끼리, 그리고 호스트와 어떻게 통신하는지. 구성도는 실제 Engine 데이터로 그립니다.',
  'pt.volumes': '볼륨 · 저장소', 'pd.volumes': '컨테이너를 지워도 남아야 하는 데이터는 볼륨에. Named Volume, Bind Mount, tmpfs의 차이를 직접 확인하세요.',
  'pt.registry': '레지스트리 · Docker Hub', 'pd.registry': '이미지를 찾고, 태그를 고르고, 내 레지스트리에 push/pull 합니다.',
  'pt.dockerfile': 'Dockerfile Studio', 'pd.dockerfile': 'Dockerfile을 쓰고, 지시사항을 배우고, Build Checks로 검사한 뒤 바로 빌드합니다. 파일은 ~/dac-workspace 에 저장됩니다.',
  'pt.build': 'Build Center', 'pd.build': 'BuildKit이 Dockerfile을 단계별로 실행하는 과정을 보고, 캐시가 얼마나 재사용되는지 비교합니다.',
  'pt.compose': 'Compose Studio', 'pd.compose': 'compose.yaml 을 작성·검증하고, 실제로 배포한 뒤 선언(YAML)과 실행 상태를 비교합니다.',
  'pt.templates': '프로젝트 템플릿', 'pd.templates': '공식 이미지로 만든 실습 프로젝트 15종. 작업 폴더(~/dac-workspace)에 복사해 바로 실행하고 마음껏 고치세요. 원본은 바뀌지 않습니다.',
  'pt.terminal': '터미널 & 로그', 'pd.terminal': '컨테이너 안의 셸, 여러 컨테이너 로그 동시 보기, Docker CLI 가이드와 --format 실습. 호스트 셸은 보안상 제공하지 않습니다.',
  'pt.monitoring': '모니터링', 'pd.monitoring': '실제 Docker 데이터: 컨테이너 자원, Compose 프로젝트별 합계, 이벤트 타임라인, 디스크 사용량.',
  'pt.troubleshooting': '트러블슈팅', 'pd.troubleshooting': '증상 → 가능한 원인 → 확인 명령 → 해결 방법 → 공식 문서. DAC 작업이 실패하면 오류 메시지로 자동 추천됩니다.',
  'pt.engine': 'Engine & 보안', 'pd.engine': 'daemon.json 설정, 로그 회전, 컨테이너 보안 점검, 방화벽 정보, Context, 시스템 자원 정리.',
  'pt.learn': 'Learning Center', 'pd.learn': 'Docker 공식 문서를 바탕으로 한 개념 모듈. 짧은 설명 + 그림 + 직접 해 보는 명령으로 구성됩니다.',
  'pt.history': '작업 기록', 'pd.history': 'DAC가 실행한 모든 작업과 실제 명령, 결과. 비밀번호와 토큰은 기록 전에 가려집니다.',
  'pt.settings': '설정', 'pd.settings': '화면, 연결, 권한 처리 방식.',
  'pt.trust': '보안 검증 현황', 'pd.trust': 'DAC 자체를 어떤 도구로 검사했고 무엇을 고쳤는지, 그리고 무엇을 아직 검증하지 못했는지 보여 줍니다. 홍보 배지가 아니라 검증 기록입니다.',
};
type Key = keyof typeof ko;
const en: Record<Key, string> = {
  'grp.start': 'Start', 'grp.understand': 'Understand', 'grp.operate': 'Operate', 'grp.develop': 'Develop', 'grp.observe': 'Observe', 'grp.manage': 'Manage', 'grp.learn': 'Learn', 'grp.etc': 'More',
  'nav.dashboard': 'Dashboard', 'nav.install': 'Installation Center', 'nav.easy': 'Easy Center', 'nav.architecture': 'Architecture', 'nav.containers': 'Containers', 'nav.images': 'Images', 'nav.networks': 'Networks', 'nav.volumes': 'Volumes', 'nav.registry': 'Registry',
  'nav.dockerfile': 'Dockerfile Studio', 'nav.build': 'Build Center', 'nav.compose': 'Compose Studio', 'nav.templates': 'Project Templates', 'nav.terminal': 'Terminal & Logs', 'nav.monitoring': 'Monitoring', 'nav.troubleshooting': 'Troubleshooting',
  'nav.engine': 'Engine & Security', 'nav.learn': 'Learning Center', 'nav.history': 'History', 'nav.settings': 'Settings', 'nav.trust': 'Security & Trust', 'nav.about': 'About',
  'st.notInstalled': 'Docker not installed', 'st.stopped': 'Daemon stopped', 'st.noPerm': 'No socket permission', 'st.ok': 'Engine running', 'st.slow': 'Engine not responding', 'st.lost': 'Status unknown',
  'c.run': 'Run', 'c.cancel': 'Cancel', 'c.confirm': 'Confirm', 'c.close': 'Close', 'c.copy': 'Copy', 'c.copied': 'Copied', 'c.refresh': 'Refresh', 'c.create': 'Create', 'c.delete': 'Delete', 'c.save': 'Save', 'c.search': 'Search', 'c.learnHere': 'Learn on this screen',
  'c.concept': 'Concept', 'c.real': 'Live', 'c.cmd': 'Command', 'c.next': 'Next', 'c.prev': 'Prev', 'c.play': 'Play', 'c.pause': 'Pause', 'c.loading': 'Loading…', 'c.none': 'Nothing here', 'c.details': 'Details', 'c.verify': 'Verify',
  'needDocker.title': 'Docker is not installed', 'needDocker.body': 'This screen needs a real Docker Engine. Learning content and concept animations still work.', 'needDocker.go': 'Open Installation Center',
  'noPerm.title': 'No permission on the Docker socket', 'noPerm.body': 'You were added to the docker group, but this DAC process does not have it yet.', 'noPerm.socket': 'DAC already runs with the docker group, but the Docker socket refuses access. Check whether its owner group or mode changed.', 'noPerm.notMember': 'This user is not in the docker group. Run the docker group step in the Install Center, then log in again.',
  'stopped.title': 'The Docker daemon is not running',
  'c.lang': '한국어로 보기', 'c.theme': 'Theme', 'th.system': 'System', 'th.light': 'Light', 'th.dark': 'Dark',
  'c.error': 'Could not load', 'c.retry': 'Retry', 'c.home': 'Go to the DAC dashboard', 'need.install': 'no Docker', 'need.start': 'stopped', 'need.permission': 'no access', 'look.design': 'Design', 'look.ember': 'Ember', 'look.classic': 'Classic', 'look.arena': 'Arena', 'look.dense': 'One screen',
  'hs.engine': 'Engine', 'hs.api': 'API', 'hs.compose': 'Compose', 'hs.buildx': 'Buildx', 'hs.context': 'Context', 'hs.group': 'docker group', 'hs.applied': 'active', 'hs.relogin': 'log in again', 'hs.none': 'not a member', 'hs.refresh': 'Refresh status',
  'pal.label': 'Search', 'pal.placeholder': 'Search menus, containers, images, commands, learning…', 'pal.none': 'No results', 'pal.move': 'move', 'pal.open': 'open', 'pal.close': 'close', 'pal.menu': 'menu',
  'lp.refs': 'Official references',
  'pager.range': '{a}–{b} of {n}', 'pager.prev': 'Previous page', 'pager.next': 'Next page', 'pager.size': 'Per page',
  'f.all': 'All', 'f.running': 'Running', 'f.stopped': 'Stopped', 'f.dac': 'DAC labs', 'f.inUse': 'In use', 'f.unused': 'Unused', 'f.dangling': 'Dangling', 'f.success': 'Succeeded', 'f.failed': 'Failed',
  'pt.dashboard': 'Dashboard', 'pd.dashboard': 'Live state of this VM and its Docker Engine.',
  'pt.install': 'Installation Center', 'pd.install': "Runs Docker's official Ubuntu install steps, explains each one, and manages the engine afterwards.",
  'pt.easy': 'Easy Center', 'pd.easy': 'Learn Docker hands-on by growing one project from install to a 3-tier deployment. Each step is checked against the real Docker state.',
  'pt.architecture': 'Docker architecture', 'pd.architecture': "Learn the structure from concept diagrams, see this VM's real values on the Live tab, and follow one command's path on the Flow tab.",
  'pt.containers': 'Containers', 'pd.containers': 'Running processes and their isolated environments. Every button runs a real docker command (Engine API).',
  'pt.images': 'Images', 'pd.images': 'Blueprints for containers: stacks of read-only layers, shared between images.',
  'pt.networks': 'Networks', 'pd.networks': 'How containers talk to each other and to the host. Diagrams are drawn from live Engine data.',
  'pt.volumes': 'Volumes & storage', 'pd.volumes': 'Data that must outlive a container belongs in a volume. Compare named volumes, bind mounts and tmpfs.',
  'pt.registry': 'Registry & Docker Hub', 'pd.registry': 'Find images, pick tags, and push or pull with your own registry.',
  'pt.dockerfile': 'Dockerfile Studio', 'pd.dockerfile': 'Write a Dockerfile, learn each instruction, run Build Checks, then build. Files are saved in ~/dac-workspace.',
  'pt.build': 'Build Center', 'pd.build': 'Watch BuildKit run a Dockerfile step by step and compare how much cache is reused.',
  'pt.compose': 'Compose Studio', 'pd.compose': 'Write and validate compose.yaml, deploy it, then compare the declaration with what is running.',
  'pt.templates': 'Project Templates', 'pd.templates': '15 practice projects built on official images. Copy one into ~/dac-workspace, run it and change it freely; the original stays untouched.',
  'pt.terminal': 'Terminal & Logs', 'pd.terminal': 'Shells inside containers, side-by-side logs, a Docker CLI guide and --format practice. No host shell is offered, for security.',
  'pt.monitoring': 'Monitoring', 'pd.monitoring': 'Live Docker data: container resources, per-project totals, the event timeline and disk usage.',
  'pt.troubleshooting': 'Troubleshooting', 'pd.troubleshooting': 'Symptom → likely cause → check command → fix → official docs. When a DAC action fails, matching entries are suggested from its error.',
  'pt.engine': 'Engine & security', 'pd.engine': 'daemon.json, log rotation, container security checks, firewall info, contexts and cleanup.',
  'pt.learn': 'Learning Center', 'pd.learn': "Concept modules based on Docker's official docs: a short explanation, a diagram and commands to try.",
  'pt.history': 'History', 'pd.history': 'Every action DAC ran, with the real command and result. Passwords and tokens are masked before they are stored.',
  'pt.settings': 'Settings', 'pd.settings': 'Display, connection and privilege handling.',
  'pt.trust': 'Security & Trust', 'pd.trust': 'Which tools checked DAC itself, what was fixed, and what has not been verified yet. A verification record, not a badge.',
};

let lang: 'ko' | 'en' = (localStorage.getItem('dac.lang') as 'ko' | 'en') || 'ko';
const subs = new Set<() => void>();
export function setLang(l: 'ko' | 'en') { lang = l; localStorage.setItem('dac.lang', l); document.documentElement.lang = l; subs.forEach((f) => f()); }
export const getLang = () => lang;
export function useLang() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lang); }
export function t(k: Key, vars?: Record<string, string | number>) { const v = (lang === 'en' ? en : ko)[k] ?? k; return vars ? v.replace(/\{(\w+)\}/g, (_, n) => String(vars[n] ?? '')) : v; }
export type { Key as I18nKey };
/** Pick a localized field from content objects like { ko, en }. */
export const L = (v: any) => (v && typeof v === 'object' ? v[lang] ?? v.ko ?? '' : v ?? '');
/** Inline ko/en pair for one-off UI text. */
export const tr = (ko: string, en: string) => (lang === 'en' ? en : ko);
export function useT() { useLang(); return { t, L, lang }; }
