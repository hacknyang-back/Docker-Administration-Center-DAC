// The diagrams of the course (정규 과정). Addresses and numbers in them are examples: the measured ones are beside the commands.
import type { Scene, SNode } from '../types.ts';

const rows: [id: string, name: string, host: string, mine: string][] = [
  ['pid', '프로세스 번호(PID)', '모든 프로세스 · sleep은 4821번', '내 프로세스만 · sleep은 1번'],
  ['net', '네트워크', '호스트의 장치, IP, 포트', '내 eth0, 내 IP, 내 포트'],
  ['mnt', '파일시스템', '호스트의 /', '이미지에서 온 /'],
  ['uts', '호스트 이름', '호스트의 이름', '컨테이너 ID'],
  ['user', '사용자 번호(UID)', 'root는 0번', 'root는 0번 (호스트와 같음)'],
];
const H = 40, Y = (i: number) => 46 + i * 46;
export const courseIsolation: Scene = {
  id: 'scene-course-isolation', title: { ko: '하나의 커널 위에서 나누고, 제한하기', en: 'One kernel: isolate, then limit' }, w: 900, h: 400,
  nodes: [
    { id: 'zh', kind: 'zone', x: 20, y: 10, w: 420, h: 270, label: '호스트에서 보면' },
    { id: 'zc', kind: 'zone', x: 460, y: 10, w: 420, h: 270, label: '컨테이너 안에서 보면' },
    ...rows.flatMap(([id, name, host, mine], i): SNode[] => [
      { id: 'h-' + id, kind: 'host', x: 36, y: Y(i), w: 388, h: H, label: name, sub: host },
      { id: 's-' + id, kind: 'host', x: 476, y: Y(i), w: 388, h: H, label: name, sub: '호스트와 같은 것이 보임' },
      { id: 'c-' + id, kind: 'container', x: 476, y: Y(i), w: 388, h: H, label: name, sub: mine, hidden: true },
    ]),
    { id: 'cg', kind: 'runc', x: 460, y: 292, w: 420, h: 42, label: 'Cgroups: 얼마나 쓰는가', sub: '메모리 64MB · CPU 0.5개 · 프로세스 50개', hidden: true },
    { id: 'kernel', kind: 'kernel', x: 20, y: 348, w: 860, h: 42, label: '리눅스 커널 (하나를 함께 씀)' },
  ],
  edges: [],
  steps: [
    { caption: { ko: '컨테이너도 호스트의 커널 위에서 도는 프로세스입니다. 아무것도 나누지 않으면 호스트와 똑같은 것이 보입니다.', en: 'A container is a process on the host kernel. Undivided, it sees what the host sees.' }, on: ['kernel', ...rows.flatMap(([id]) => ['h-' + id, 's-' + id])] },
    { caption: { ko: 'PID Namespace: 안에서는 자기 프로세스만 보이고 번호가 1부터 시작합니다. 호스트에서는 같은 프로세스가 다른 번호로 보입니다.', en: 'PID namespace: only its own processes, numbered from 1.' }, hide: ['s-pid'], show: ['c-pid'], on: ['h-pid', 'c-pid', 'kernel'] },
    { caption: { ko: 'Network Namespace: 네트워크 장치, IP, 포트가 따로입니다. 그래서 컨테이너마다 80번 포트를 쓸 수 있습니다.', en: 'Network namespace: its own devices, addresses and ports.' }, hide: ['s-net'], show: ['c-net'], on: ['h-net', 'c-net', 'kernel'] },
    { caption: { ko: 'Mount Namespace: 이미지에서 온 파일시스템이 / 로 보입니다. 호스트의 파일은 보이지 않습니다.', en: 'Mount namespace: the image is its /.' }, hide: ['s-mnt'], show: ['c-mnt'], on: ['h-mnt', 'c-mnt', 'kernel'] },
    { caption: { ko: 'UTS Namespace: 호스트 이름이 따로입니다. 정하지 않으면 컨테이너 ID의 앞부분이 이름이 됩니다.', en: 'UTS namespace: its own host name.' }, hide: ['s-uts'], show: ['c-uts'], on: ['h-uts', 'c-uts', 'kernel'] },
    { caption: { ko: 'User Namespace: 기본 설정에서는 나누지 않습니다. 컨테이너의 root는 호스트와 같은 0번입니다. 그래서 조심해야 합니다.', en: 'User namespace: not divided by default. Root inside is UID 0 on the host too.' }, hide: ['s-user'], show: ['c-user'], on: ['h-user', 'c-user', 'kernel'], mark: { 'c-user': 'warn' } },
    { caption: { ko: 'Cgroups: 여기까지는 "무엇이 보이는가"였습니다. "얼마나 쓰는가"는 따로 겁니다. 커널은 끝까지 하나입니다.', en: 'Cgroups: how much it may use is set apart from what it sees. The kernel is still one.' }, show: ['cg'], on: [...rows.map(([id]) => 'c-' + id), 'kernel', 'cg'], mark: { cg: 'new' } },
  ],
};

export const courseNetwork: Scene = {
  id: 'scene-course-network', title: { ko: '컨테이너의 통신 세 가지', en: 'Three ways containers talk' }, w: 900, h: 370,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'in', label: { ko: '① 컨테이너끼리', en: '1. Between containers' } }, { v: 'pub', label: { ko: '② 밖에서 들어오기', en: '2. From outside' } }, { v: 'split', label: { ko: '③ 네트워크 나누기', en: '3. Split networks' } }] }],
  nodes: [
    // 1: A → veth → bridge → veth → B
    { id: 'a-host', kind: 'zone', x: 10, y: 8, w: 880, h: 354, label: 'Docker 호스트', hidden: true },
    { id: 'a-app', kind: 'container', x: 50, y: 60, w: 220, h: 60, label: 'A: dacedu-app', sub: 'eth0 172.18.0.3', hidden: true },
    { id: 'a-web', kind: 'container', x: 630, y: 60, w: 220, h: 60, label: 'B: dacedu-web', sub: 'eth0 172.18.0.2', hidden: true },
    { id: 'a-dns', kind: 'daemon', x: 350, y: 60, w: 200, h: 60, label: 'Docker DNS', sub: '127.0.0.11', hidden: true },
    { id: 'a-v1', kind: 'shim', x: 85, y: 190, w: 150, h: 48, label: 'veth', sub: '호스트 쪽 끝', hidden: true },
    { id: 'a-v2', kind: 'shim', x: 665, y: 190, w: 150, h: 48, label: 'veth', sub: '호스트 쪽 끝', hidden: true },
    { id: 'a-br', kind: 'network', x: 250, y: 290, w: 400, h: 54, label: 'bridge: dacedu-front', sub: '172.18.0.0/16', hidden: true },
    // 2: client → host port → container port
    { id: 'b-host', kind: 'zone', x: 225, y: 8, w: 665, h: 354, label: 'Docker 호스트', hidden: true },
    { id: 'b-client', kind: 'user', x: 10, y: 90, w: 180, h: 60, label: '클라이언트', sub: '127.0.0.1:18080', hidden: true },
    { id: 'b-port', kind: 'host', x: 250, y: 90, w: 180, h: 60, label: '호스트 포트 18080', sub: '-p 127.0.0.1:18080:80', hidden: true },
    { id: 'b-nat', kind: 'firewall', x: 250, y: 260, w: 180, h: 60, label: '받아서 넘기기', sub: 'NAT 또는 docker-proxy', hidden: true },
    { id: 'b-br', kind: 'network', x: 480, y: 260, w: 150, h: 60, label: 'bridge', sub: 'docker0', hidden: true },
    { id: 'b-ctr', kind: 'container', x: 690, y: 245, w: 180, h: 90, label: '컨테이너 포트 80', sub: 'dacedu-pub (nginx)', hidden: true },
    { id: 'b-exp', kind: 'file', x: 690, y: 90, w: 180, h: 60, label: 'EXPOSE 80', sub: '이미지에 적힌 설명', hidden: true },
    // 3: front and back
    { id: 'c-out', kind: 'user', x: 20, y: 34, w: 130, h: 54, label: '밖', hidden: true },
    { id: 'c-web', kind: 'web', x: 215, y: 34, w: 170, h: 54, label: 'web', sub: 'front', hidden: true },
    { id: 'c-app', kind: 'app', x: 440, y: 120, w: 170, h: 54, label: 'app', sub: 'front · back', hidden: true },
    { id: 'c-db', kind: 'db', x: 700, y: 34, w: 170, h: 54, label: 'db', sub: 'back', hidden: true },
    { id: 'c-front', kind: 'network', x: 200, y: 216, w: 300, h: 50, label: 'front 네트워크', hidden: true },
    { id: 'c-back', kind: 'network', x: 510, y: 304, w: 360, h: 50, label: 'back 네트워크', sub: '--internal', hidden: true },
    { id: 'c-net', kind: 'host', x: 20, y: 304, w: 150, h: 50, label: '인터넷', hidden: true },
  ],
  edges: [
    { id: 'a1', from: 'a-app', to: 'a-v1' }, { id: 'a2', from: 'a-v1', to: 'a-br' }, { id: 'a3', from: 'a-br', to: 'a-v2' }, { id: 'a4', from: 'a-v2', to: 'a-web' },
    { id: 'aq', from: 'a-app', to: 'a-dns', off: -12, label: '?' }, { id: 'ar', from: 'a-dns', to: 'a-app', off: -12, label: 'IP' },
    { id: 'b1', from: 'b-client', to: 'b-port' }, { id: 'b2', from: 'b-port', to: 'b-nat' }, { id: 'b3', from: 'b-nat', to: 'b-br' }, { id: 'b4', from: 'b-br', to: 'b-ctr' },
    { id: 'c1', from: 'c-out', to: 'c-web' }, { id: 'c2', from: 'c-web', to: 'c-front' }, { id: 'c3', from: 'c-front', to: 'c-app' }, { id: 'c4', from: 'c-app', to: 'c-back' }, { id: 'c5', from: 'c-back', to: 'c-db' },
    { id: 'cx', from: 'c-web', to: 'c-db', blocked: true, label: '안 됨: 이름도 안 풀림' }, { id: 'cy', from: 'c-back', to: 'c-net', blocked: true, label: '안 됨: 밖으로 나갈 길이 없음' },
  ],
  steps: [
    { when: { view: 'in' }, caption: { ko: '네트워크에 붙이면 Docker가 veth 한 쌍을 만듭니다. 한쪽 끝은 컨테이너의 eth0이 되고, 다른 쪽 끝은 호스트의 bridge에 이어집니다. IP는 그 네트워크의 대역에서 하나 받습니다.', en: 'Attaching makes a veth pair: eth0 inside, the other end on the bridge. The address comes from the range of the network.' }, show: ['a-host', 'a-app', 'a-web', 'a-v1', 'a-v2', 'a-br'], on: ['a-app', 'a-web', 'a-v1', 'a-v2', 'a-br'] },
    { when: { view: 'in' }, caption: { ko: 'A가 "dacedu-web의 IP는?" 하고 묻습니다. 직접 만든 네트워크에서는 Docker DNS가 답합니다. DNS는 IP만 알려 줍니다.', en: 'A asks for the address of dacedu-web. On a network of your own the Docker DNS answers.' }, show: ['a-dns'], on: ['a-app', 'a-dns'], flow: ['aq', 'ar'] },
    { when: { view: 'in' }, caption: { ko: '통신은 DNS를 거치지 않습니다. A → veth → bridge → veth → B로 갑니다.', en: 'The traffic itself goes A → veth → bridge → veth → B.' }, on: ['a-app', 'a-v1', 'a-br', 'a-v2', 'a-web'], flow: ['a1', 'a2', 'a3', 'a4'], mark: { 'a-web': 'ok' } },
    { when: { view: 'pub' }, caption: { ko: 'nginx는 자기 네트워크 안에서 80번을 엽니다. EXPOSE 80은 이미지에 적힌 설명일 뿐이라, 이것만으로는 호스트의 포트가 열리지 않습니다. 클라이언트는 아직 접속할 수 없습니다.', en: 'nginx listens on 80 in its own network. EXPOSE only describes that.' }, show: ['b-host', 'b-client', 'b-ctr', 'b-exp'], on: ['b-ctr', 'b-exp'], mark: { 'b-client': 'err' } },
    { when: { view: 'pub' }, caption: { ko: '-p 127.0.0.1:18080:80으로 켜면 호스트의 18080번이 열립니다. 앞이 호스트 포트, 뒤가 컨테이너 포트입니다.', en: 'With -p the host opens 18080: host port first, container port second.' }, show: ['b-port'], hide: ['b-exp'], on: ['b-port', 'b-ctr'], mark: { 'b-port': 'new' } },
    { when: { view: 'pub' }, caption: { ko: '클라이언트 → 호스트 포트 → 컨테이너 포트. 가운데를 NAT 규칙(DNAT)이 넘기는지 docker-proxy가 넘기는지는 어디서 접속했는지, 방화벽 백엔드와 설정이 무엇인지에 따라 다릅니다.', en: 'Client → host port → container port. Whether NAT rules or docker-proxy pass it on depends on the origin, the firewall backend and the settings.' }, show: ['b-nat', 'b-br'], on: ['b-client', 'b-port', 'b-nat', 'b-br', 'b-ctr'], flow: ['b1', 'b2', 'b3', 'b4'], mark: { 'b-client': 'ok' } },
    { when: { view: 'split' }, caption: { ko: 'web은 front에, db는 back에, app은 둘 다에 붙였습니다.', en: 'web is on front, db on back, app on both.' }, show: ['c-out', 'c-web', 'c-app', 'c-db', 'c-front', 'c-back'], hide: ['cx'], on: ['c-web', 'c-app', 'c-db', 'c-front', 'c-back'] },
    { when: { view: 'split' }, caption: { ko: '되는 통신: 밖 → web → app → db. 옆에 있는 것끼리는 같은 네트워크에 있습니다.', en: 'Works: outside → web → app → db.' }, on: ['c-out', 'c-web', 'c-front', 'c-app', 'c-back', 'c-db'], flow: ['c1', 'c2', 'c3', 'c4', 'c5'] },
    { when: { view: 'split' }, caption: { ko: '안 되는 통신: web → db. 함께 붙은 네트워크가 없어서 db라는 이름도 풀리지 않습니다.', en: 'Does not work: web → db. They share no network, so not even the name resolves.' }, show: ['cx'], on: ['c-web', 'c-db', 'cx'] },
    { when: { view: 'split' }, caption: { ko: '안 되는 통신: db → 인터넷. back은 --internal이라 밖으로 나가는 길이 없습니다.', en: 'Does not work: db → internet. back is --internal.' }, show: ['c-net'], hide: ['cx'], on: ['c-db', 'c-back', 'c-net', 'cy'] },
  ],
};
