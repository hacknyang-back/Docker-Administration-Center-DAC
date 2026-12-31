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

/** One stack of layers, from the bottom up. */
const stack = (id: string, x: number, w: number, h: number, bottom: number, layers: [kind: SNode['kind'], label: string, sub?: string][]): SNode[] =>
  layers.map(([kind, label, sub], i) => ({ id: `${id}${i}`, kind, x, y: bottom - (i + 1) * (h + 8), w, h, label, sub, hidden: true }));
const seat = stack('a', 260, 380, 58, 366, [
  ['host', '내 컴퓨터: Windows', '하드웨어와 그 위의 운영체제'], ['firewall', 'VMware', 'Type 2 하이퍼바이저'], ['kernel', '가상머신: Ubuntu 22.04', '게스트 OS. 자기 리눅스 커널이 있음'],
  ['daemon', 'Docker Engine', 'Ubuntu 위에서 도는 프로그램'], ['container', '컨테이너들', 'Ubuntu의 커널을 함께 쓰는 프로세스'],
]);
const col = (k: string, x: number, layers: [SNode['kind'], string, string?][]) => stack(k, x + 10, 260, 50, 352, layers);
const three = [
  ...col('p', 20, [['host', '하드웨어'], ['kernel', '운영체제', '커널 하나'], ['app', '라이브러리와 앱', '모두 함께 씀']]),
  ...col('v', 310, [['host', '하드웨어'], ['firewall', '하이퍼바이저', 'Type 2면 아래에 호스트 OS도 있음'], ['kernel', '게스트 OS', '가상머신마다 커널이 따로'], ['app', '라이브러리와 앱', '가상머신마다']]),
  ...col('c', 600, [['host', '하드웨어'], ['kernel', '운영체제', '커널 하나를 함께 씀'], ['daemon', 'Docker Engine', '만들고 관리함'], ['container', '컨테이너마다', '라이브러리와 앱']]),
];
const zones: SNode[] = ([['zp', '물리 서버', 20], ['zv', '가상머신', 310], ['zc', '컨테이너', 600]] as const).map(([id, label, x]) => ({ id, kind: 'zone', x, y: 8, w: 280, h: 354, label, hidden: true }));
const ids = (k: string, n: number) => Array.from({ length: n }, (_, i) => k + i);
export const courseLayers: Scene = {
  id: 'scene-course-layers', title: { ko: '층으로 견주기', en: 'Layer by layer' }, w: 900, h: 372,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'seat', label: { ko: '① 내 자리', en: '1. Your seat' } }, { v: 'three', label: { ko: '② 셋을 나란히', en: '2. Side by side' } }] }],
  nodes: [...seat, ...zones, ...three], edges: [],
  steps: [
    { when: { view: 'seat' }, caption: { ko: '맨 아래는 내 컴퓨터입니다. Windows가 하드웨어를 관리합니다.', en: 'At the bottom: your computer and Windows.' }, show: ['a0'], on: ['a0'] },
    { when: { view: 'seat' }, caption: { ko: 'VMware는 Windows 위에 설치한 프로그램이고, 가상의 컴퓨터를 만들어 줍니다. 운영체제 위에서 도는 하이퍼바이저라서 Type 2입니다.', en: 'VMware makes virtual computers. It runs on an operating system: type 2.' }, show: ['a1'], on: ['a1'] },
    { when: { view: 'seat' }, caption: { ko: '그 가상의 컴퓨터에 Ubuntu를 설치했습니다. 여기서부터 커널이 리눅스입니다. 컨테이너가 쓰는 것도 이 커널입니다.', en: 'Ubuntu is installed in it. From here on the kernel is Linux.' }, show: ['a2'], on: ['a2'] },
    { when: { view: 'seat' }, caption: { ko: 'Docker Engine은 Ubuntu 위에서 도는 프로그램입니다. 새 운영체제도, 새 하이퍼바이저도 아닙니다.', en: 'Docker Engine is a program on Ubuntu, not another operating system.' }, show: ['a3'], on: ['a3'] },
    { when: { view: 'seat' }, caption: { ko: '컨테이너는 Docker Engine이 켠 프로세스입니다. 커널은 Ubuntu의 것을 함께 씁니다.', en: 'Containers are processes. They share the kernel of Ubuntu.' }, show: ['a4'], on: ['a4', 'a2'] },
    { when: { view: 'three' }, caption: { ko: '물리 서버(Bare Metal): 운영체제 하나 위에서 모든 앱이 라이브러리와 자원을 함께 씁니다.', en: 'Bare metal: one operating system for every application.' }, show: ['zp', ...ids('p', 3)], on: ids('p', 3) },
    { when: { view: 'three' }, caption: { ko: '가상머신: 하이퍼바이저가 하드웨어를 나누고, 가상머신마다 운영체제와 커널이 따로 있습니다.', en: 'Virtual machines: each has an operating system and a kernel of its own.' }, show: ['zv', ...ids('v', 4)], on: ids('v', 4) },
    { when: { view: 'three' }, caption: { ko: '컨테이너: 커널은 하나이고, 컨테이너마다 라이브러리와 앱만 따로입니다.', en: 'Containers: one kernel, and libraries and applications of their own.' }, show: ['zc', ...ids('c', 4)], on: ids('c', 4) },
    { when: { view: 'three' }, caption: { ko: '커널만 견주면 이렇습니다. 가상머신은 저마다 하나씩, 컨테이너는 모두 함께 하나. 격리는 가상머신이 더 강하고, 컨테이너는 부팅이 없어 가볍습니다.', en: 'Compare the kernels: one for each virtual machine, one for all containers.' }, on: ['p1', 'v2', 'c1'] },
  ],
};

export const courseEngine: Scene = {
  id: 'scene-course-engine', title: { ko: 'docker run 한 줄이 프로세스가 되기까지', en: 'From docker run to a process' }, w: 900, h: 330,
  nodes: [
    { id: 'z', kind: 'zone', x: 190, y: 8, w: 700, h: 314, label: 'Docker 호스트 (Ubuntu)' },
    { id: 'cli', kind: 'cli', x: 14, y: 50, w: 150, h: 56, label: 'docker CLI', sub: 'docker run nginx' },
    { id: 'sock', kind: 'socket', x: 206, y: 50, w: 150, h: 56, label: 'Engine API', sub: '/var/run/docker.sock' },
    { id: 'd', kind: 'daemon', x: 392, y: 50, w: 170, h: 56, label: 'dockerd', sub: '이미지, 네트워크, 볼륨' },
    { id: 'c', kind: 'containerd', x: 600, y: 50, w: 270, h: 56, label: 'containerd', sub: '이미지 저장, 컨테이너의 생애' },
    { id: 'img', kind: 'image', x: 206, y: 150, w: 150, h: 56, label: '이미지', sub: '없으면 레지스트리에서', hidden: true },
    { id: 'net', kind: 'network', x: 392, y: 150, w: 170, h: 56, label: '네트워크', sub: 'veth, IP', hidden: true },
    { id: 'shim', kind: 'shim', x: 600, y: 150, w: 150, h: 56, label: 'containerd-shim', sub: '컨테이너마다 하나', hidden: true },
    { id: 'runc', kind: 'runc', x: 770, y: 150, w: 100, h: 56, label: 'runc', sub: '만들고 끝남', hidden: true },
    { id: 'p', kind: 'container', x: 600, y: 256, w: 270, h: 52, label: 'nginx 프로세스', sub: '안에서는 PID 1', hidden: true },
  ],
  edges: [
    { id: 'e1', from: 'cli', to: 'sock' }, { id: 'e2', from: 'sock', to: 'd' }, { id: 'e3', from: 'd', to: 'c' }, { id: 'e4', from: 'd', to: 'img' }, { id: 'e5', from: 'd', to: 'net' },
    { id: 'e6', from: 'c', to: 'shim' }, { id: 'e7', from: 'shim', to: 'runc' }, { id: 'e8', from: 'runc', to: 'p' }, { id: 'e9', from: 'shim', to: 'p' },
  ],
  steps: [
    { caption: { ko: 'CLI는 명령을 HTTP 요청으로 바꿔 소켓 파일로 보냅니다. 컨테이너를 만드는 것은 CLI가 아닙니다.', en: 'The CLI turns the command into an HTTP request on the socket.' }, on: ['cli', 'sock'], flow: ['e1'] },
    { caption: { ko: 'dockerd(데몬)가 요청을 받습니다. DAC도 같은 소켓으로 같은 API를 부릅니다.', en: 'dockerd answers the API. DAC calls the same one.' }, on: ['sock', 'd'], flow: ['e2'] },
    { caption: { ko: '첫째, 이미지를 찾습니다. 이 컴퓨터에 없으면 레지스트리에서 받습니다.', en: 'First the image: pulled when it is not here.' }, show: ['img'], on: ['d', 'img'], flow: ['e4'] },
    { caption: { ko: '둘째, 컨테이너를 만듭니다(create). 쓰기 레이어와 설정이 생겼고 프로세스는 아직 없습니다.', en: 'Second, the container is created. There is no process yet.' }, on: ['d', 'c'], flow: ['e3'] },
    { caption: { ko: '셋째, 네트워크에 붙입니다. veth를 만들고 IP를 줍니다.', en: 'Third, it is connected to a network.' }, show: ['net'], on: ['d', 'net'], flow: ['e5'] },
    { caption: { ko: '넷째, 켭니다(start). containerd가 shim을 띄우고, shim이 runc를 부릅니다.', en: 'Fourth, start: containerd starts a shim, and the shim calls runc.' }, show: ['shim', 'runc'], on: ['c', 'shim', 'runc'], flow: ['e6', 'e7'] },
    { caption: { ko: 'runc는 커널에 Namespace와 Cgroups를 만들게 하고 nginx를 켭니다.', en: 'runc sets up namespaces and cgroups, and starts nginx.' }, show: ['p'], on: ['runc', 'p'], flow: ['e8'] },
    { caption: { ko: 'runc는 끝났습니다. shim이 남아 nginx의 부모가 되고, 출력과 종료 코드를 맡습니다. 부모가 dockerd가 아니라는 것이 중요합니다.', en: 'runc is gone. The shim stays as the parent, not dockerd.' }, hide: ['runc'], on: ['shim', 'p'], flow: ['e9'] },
  ],
};

export const courseImage: Scene = {
  id: 'scene-course-image', title: { ko: '이름에서 레이어까지, 그리고 쓰기 레이어', en: 'From a name to layers, and the writable layer' }, w: 900, h: 330,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'name', label: { ko: '① 이름에서 레이어까지', en: '1. From a name to layers' } }, { v: 'cow', label: { ko: '② 쓰기 레이어', en: '2. The writable layer' } }] }],
  nodes: [
    { id: 'tag', kind: 'user', x: 20, y: 150, w: 150, h: 56, label: 'nginx:alpine', sub: '이름과 태그', hidden: true },
    { id: 'idx', kind: 'registry', x: 210, y: 150, w: 160, h: 56, label: 'Image Index', sub: '다이제스트로 가리킴', hidden: true },
    { id: 'm1', kind: 'image', x: 420, y: 92, w: 180, h: 56, label: '매니페스트: amd64', sub: '이 컴퓨터의 것', hidden: true },
    { id: 'm2', kind: 'image', x: 420, y: 220, w: 180, h: 56, label: '매니페스트: arm64', sub: '받지 않음', hidden: true },
    { id: 'cfg', kind: 'file', x: 660, y: 30, w: 210, h: 48, label: 'Config', sub: '시작 명령, 환경 변수', hidden: true },
    ...['레이어 3: 설정 파일', '레이어 2: nginx', '레이어 1: 알파인 리눅스'].map((label, i): SNode => ({ id: 'l' + (3 - i), kind: 'layer', x: 660, y: 110 + i * 46, w: 210, h: 42, label, hidden: true })),
    { id: 'wa', kind: 'container', x: 40, y: 30, w: 390, h: 96, label: '', hidden: true }, { id: 'wb', kind: 'container', x: 470, y: 30, w: 390, h: 96, label: '', hidden: true },
    { id: 'ta', kind: 'note', x: 54, y: 32, w: 390, h: 26, label: '컨테이너 a의 쓰기 레이어', hidden: true }, { id: 'tb', kind: 'note', x: 484, y: 32, w: 390, h: 26, label: '컨테이너 b의 쓰기 레이어', hidden: true },
    { id: 'c-pw', kind: 'file', x: 52, y: 66, w: 176, h: 48, label: '/etc/passwd', sub: '복사한 뒤 고침 (C)', hidden: true },
    { id: 'c-sh', kind: 'file', x: 240, y: 66, w: 178, h: 48, label: '/etc/shadow', sub: '지웠다는 표시 (D)', hidden: true },
    { id: 'im', kind: 'layer', x: 40, y: 206, w: 820, h: 106, label: '', hidden: true }, { id: 'ti', kind: 'note', x: 54, y: 214, w: 820, h: 28, label: '이미지의 레이어 (읽기 전용, 둘이 함께 씀)', hidden: true },
    { id: 'pw', kind: 'file', x: 250, y: 248, w: 180, h: 48, label: '/etc/passwd', sub: '원래 내용', hidden: true }, { id: 'sh', kind: 'file', x: 470, y: 248, w: 180, h: 48, label: '/etc/shadow', sub: '원래 내용', hidden: true },
  ],
  edges: [
    { id: 'e1', from: 'tag', to: 'idx' }, { id: 'e2', from: 'idx', to: 'm1' }, { id: 'e3', from: 'idx', to: 'm2', dashed: true }, { id: 'e4', from: 'm1', to: 'cfg' }, { id: 'e5', from: 'm1', to: 'l3' },
    { id: 'cow', from: 'pw', to: 'c-pw' },
  ],
  steps: [
    { when: { view: 'name' }, caption: { ko: '우리가 적는 것은 이름과 태그입니다. 태그는 다른 이미지로 옮겨 붙을 수 있습니다.', en: 'We write a name and a tag. A tag can move.' }, show: ['tag'], on: ['tag'] },
    { when: { view: 'name' }, caption: { ko: '태그는 지금 어떤 내용을 가리키는지 정해 둔 것입니다. 그 내용의 값이 다이제스트이고, 플랫폼이 여럿이면 Image Index가 나옵니다.', en: 'It points at content, named by its digest: here an image index.' }, show: ['idx'], on: ['tag', 'idx'], flow: ['e1'] },
    { when: { view: 'name' }, caption: { ko: 'Index에는 플랫폼마다 매니페스트가 있습니다. 이 컴퓨터는 amd64이므로 그것만 받습니다.', en: 'The index lists a manifest for each platform. Only ours is pulled.' }, show: ['m1', 'm2'], on: ['idx', 'm1'], flow: ['e2'] },
    { when: { view: 'name' }, caption: { ko: '매니페스트에는 설정(config) 하나와 레이어의 차례가 적혀 있습니다. 이미 있는 레이어는 다시 받지 않습니다.', en: 'A manifest names one config and the layers in order.' }, show: ['cfg', 'l1', 'l2', 'l3'], on: ['m1', 'cfg', 'l1', 'l2', 'l3'], flow: ['e4', 'e5'] },
    { when: { view: 'cow' }, caption: { ko: '이미지 하나로 컨테이너 둘을 켰습니다. 이미지는 함께 쓰고, 쓰기 레이어는 저마다 하나씩입니다. 지금은 비어 있습니다.', en: 'Two containers from one image. Each has an empty writable layer.' }, show: ['im', 'ti', 'pw', 'sh', 'wa', 'wb', 'ta', 'tb'], on: ['wa', 'wb', 'ta', 'tb'] },
    { when: { view: 'cow' }, caption: { ko: '읽을 때는 위에서부터 찾습니다. 쓰기 레이어에 없으면 이미지의 파일이 보입니다.', en: 'Reads look from the top down, and reach the image.' }, on: ['im', 'ti', 'pw', 'sh'] },
    { when: { view: 'cow' }, caption: { ko: 'a에서 /etc/passwd를 고칩니다. 먼저 쓰기 레이어로 복사한 뒤 그 사본을 고칩니다. 이것이 Copy-on-Write입니다.', en: 'Changing a file copies it up first: copy-on-write.' }, show: ['c-pw'], on: ['wa', 'ta', 'c-pw', 'pw'], flow: ['cow'] },
    { when: { view: 'cow' }, caption: { ko: 'a에서 /etc/shadow를 지웁니다. 이미지는 고칠 수 없으므로 "지웠음" 표시만 위에 생깁니다. b에서는 그대로 보입니다.', en: 'Deleting only puts a mark on top. b still sees the file.' }, show: ['c-sh'], on: ['wa', 'ta', 'c-sh', 'sh'] },
    { when: { view: 'cow' }, caption: { ko: 'a를 지우면 a의 쓰기 레이어가 없어집니다. 이미지와 b는 그대로입니다.', en: 'Removing a removes its writable layer. The image and b stay.' }, hide: ['wa', 'ta', 'c-pw', 'c-sh'], on: ['wb', 'tb', 'im', 'ti', 'pw', 'sh'] },
  ],
};

export const courseLife: Scene = {
  id: 'scene-course-life', title: { ko: '컨테이너의 상태가 바뀌는 길', en: 'How a container changes state' }, w: 900, h: 286,
  nodes: [
    { id: 'none', kind: 'note', x: 14, y: 114, w: 120, h: 30, label: '이미지만 있음' },
    { id: 'created', kind: 'file', x: 170, y: 100, w: 140, h: 58, label: 'created', sub: '프로세스 없음' },
    { id: 'running', kind: 'container', x: 400, y: 100, w: 160, h: 58, label: 'running', sub: 'PID 1이 돌고 있음' },
    { id: 'paused', kind: 'network', x: 400, y: 14, w: 160, h: 52, label: 'paused', sub: '메모리에 그대로 멈춤' },
    { id: 'exited', kind: 'host', x: 660, y: 100, w: 150, h: 58, label: 'exited', sub: '종료 코드가 남음' },
    { id: 'restarting', kind: 'network', x: 400, y: 216, w: 160, h: 52, label: 'restarting', sub: '재시작 정책이 기다리는 중' },
    { id: 'gone', kind: 'zone', x: 660, y: 216, w: 150, h: 52, label: '없음 (상태가 아님)' },
  ],
  edges: [
    { id: 'create', from: 'none', to: 'created' }, { id: 'start', from: 'created', to: 'running', label: 'start' },
    { id: 'pause', from: 'running', to: 'paused', label: 'pause', off: 22 }, { id: 'unpause', from: 'paused', to: 'running', label: 'unpause', off: 22 },
    { id: 'end', from: 'running', to: 'exited', label: 'stop', off: 12 }, { id: 'again', from: 'exited', to: 'running', label: 'start', off: 12 },
    { id: 'retry', from: 'exited', to: 'restarting' }, { id: 'retried', from: 'restarting', to: 'running' }, { id: 'rm', from: 'exited', to: 'gone', label: 'rm' },
  ],
  steps: [
    { caption: { ko: 'docker create: 컨테이너만 만듭니다. 이름, 설정, 쓰기 레이어가 생겼고 프로세스는 없습니다.', en: 'docker create: a container, but no process.' }, on: ['none', 'created'], flow: ['create'] },
    { caption: { ko: 'docker start: PID 1을 켭니다. docker run은 create와 start를 한 번에 합니다.', en: 'docker start runs PID 1. docker run is create and start.' }, on: ['created', 'running'], flow: ['start'] },
    { caption: { ko: 'docker pause와 unpause: 프로세스를 끝내지 않고 얼렸다가 풉니다. PID가 그대로입니다.', en: 'pause freezes the processes; they keep their PID.' }, on: ['running', 'paused'], flow: ['pause', 'unpause'] },
    { caption: { ko: 'PID 1이 끝나면 exited입니다. 스스로 끝나도, stop이나 kill로 끝나도 같습니다. 종료 코드로 까닭을 가립니다.', en: 'When PID 1 ends, the container is exited, whatever the reason.' }, on: ['running', 'exited'], flow: ['end'] },
    { caption: { ko: 'docker start: 같은 컨테이너를 다시 켭니다. 쓰기 레이어가 남아 있고 PID는 새로 받습니다.', en: 'docker start runs the same container again, with a new PID.' }, on: ['exited', 'running'], flow: ['again'] },
    { caption: { ko: '재시작 정책(--restart)이 있으면 Engine이 저절로 다시 켭니다. 다시 켜기를 기다리는 동안이 restarting입니다.', en: 'With a restart policy the Engine starts it again: restarting.' }, on: ['exited', 'restarting', 'running'], flow: ['retry', 'retried'] },
    { caption: { ko: 'docker rm: 컨테이너가 없어집니다. "삭제됨"이라는 상태는 없습니다. 물어보면 그런 것이 없다고 답합니다.', en: 'docker rm: the object is gone. "Removed" is not a state.' }, on: ['exited', 'gone'], flow: ['rm'] },
  ],
};

const dockerfile = ['FROM node:22-alpine', 'WORKDIR /app', 'COPY server.js .', 'ENV, EXPOSE, USER', 'CMD ["node", "server.js"]'];
export const courseDockerfile: Scene = {
  id: 'scene-course-dockerfile', title: { ko: '빌드할 때 하는 일, 실행할 때 하는 일', en: 'At build time, and at run time' }, w: 900, h: 330,
  nodes: [
    { id: 'zf', kind: 'zone', x: 14, y: 8, w: 250, h: 314, label: 'Dockerfile' }, { id: 'zi', kind: 'zone', x: 318, y: 8, w: 260, h: 314, label: '이미지 (docker build)' }, { id: 'zc', kind: 'zone', x: 632, y: 8, w: 254, h: 314, label: '컨테이너 (docker run)' },
    ...dockerfile.map((label, i): SNode => ({ id: 'f' + i, kind: 'file', x: 28, y: 40 + i * 54, w: 222, h: 42, label })),
    { id: 'i0', kind: 'layer', x: 332, y: 40, w: 232, h: 42, label: '알파인 리눅스와 Node.js', sub: '맨 아래 레이어 (베이스 이미지)', hidden: true },
    { id: 'i1', kind: 'layer', x: 332, y: 94, w: 232, h: 42, label: '/app 폴더', hidden: true },
    { id: 'i2', kind: 'layer', x: 332, y: 148, w: 232, h: 42, label: 'server.js', hidden: true },
    { id: 'i3', kind: 'image', x: 332, y: 202, w: 232, h: 96, label: '설정 (config)', sub: '환경 변수, 포트, 사용자, 시작 명령', hidden: true },
    { id: 'cw', kind: 'container', x: 646, y: 140, w: 226, h: 58, label: '쓰기 레이어', sub: '실행하면서 바뀐 파일', hidden: true },
    { id: 'cp', kind: 'cli', x: 646, y: 214, w: 226, h: 72, label: 'node server.js', sub: 'PID 1, 사용자 node', hidden: true },
  ],
  edges: [{ id: 'e0', from: 'f0', to: 'i0' }, { id: 'e1', from: 'f1', to: 'i1' }, { id: 'e2', from: 'f2', to: 'i2' }, { id: 'e3', from: 'f3', to: 'i3' }, { id: 'e4', from: 'f4', to: 'i3' }, { id: 'r1', from: 'i3', to: 'cp' }, { id: 'r2', from: 'i2', to: 'cw' }],
  steps: [
    { caption: { ko: 'docker build는 Dockerfile을 위에서 아래로 읽습니다. FROM은 바탕이 될 이미지입니다.', en: 'docker build reads from the top. FROM is the base.' }, show: ['i0'], on: ['f0', 'i0'], flow: ['e0'] },
    { caption: { ko: 'WORKDIR은 앞으로 일할 폴더를 정하고, 없으면 만듭니다.', en: 'WORKDIR sets the folder, and makes it.' }, show: ['i1'], on: ['f1', 'i1'], flow: ['e1'] },
    { caption: { ko: 'COPY는 내 컴퓨터의 파일을 이미지에 넣습니다. RUN도 이때 실행됩니다. 여기까지가 파일을 바꾸는 지시어이고, 레이어가 됩니다.', en: 'COPY puts files in. RUN runs here too. These make layers.' }, show: ['i2'], on: ['f2', 'i2'], flow: ['e2'] },
    { caption: { ko: 'ENV, EXPOSE, USER는 설정에 적힙니다. EXPOSE는 설명일 뿐 포트를 열지 않습니다.', en: 'ENV, EXPOSE and USER are written in the config.' }, show: ['i3'], on: ['f3', 'i3'], flow: ['e3'] },
    { caption: { ko: 'CMD도 설정에 적히기만 합니다. 빌드할 때는 실행하지 않습니다.', en: 'CMD is only written down. It does not run at build time.' }, on: ['f4', 'i3'], flow: ['e4'] },
    { caption: { ko: 'docker run: 이미지 위에 쓰기 레이어를 얹고, 설정에 적힌 사용자와 환경 변수로 CMD를 실행합니다.', en: 'docker run adds a writable layer and runs CMD with those settings.' }, show: ['cw', 'cp'], on: ['i3', 'cp', 'cw'], flow: ['r1', 'r2'] },
    { caption: { ko: '컨테이너를 몇 번 켜도 빌드는 다시 하지 않습니다. Dockerfile을 고쳤으면 빌드하고, 컨테이너를 새로 만들어야 합니다.', en: 'Running again does not build again. After a change: build, then a new container.' }, on: ['i0', 'i1', 'i2', 'i3', 'cp', 'cw'] },
  ],
};

const chain = ['FROM busybox', 'COPY deps.txt .', 'RUN 라이브러리 설치', 'COPY app.txt .', 'CMD'];
const both = ['FROM node AS build', 'COPY, RUN: 만들기', 'index.html'];
export const courseCache: Scene = {
  id: 'scene-course-cache', title: { ko: '어느 단계가 다시 도나', en: 'Which steps run again' }, w: 900, h: 264,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'cache', label: { ko: '① 빌드 캐시', en: '1. The build cache' } }, { v: 'multi', label: { ko: '② 여러 단계 빌드', en: '2. Multi-stage build' } }] }],
  nodes: [
    ...chain.map((label, i): SNode => ({ id: 's' + i, kind: 'layer', x: 14 + i * 178, y: 40, w: 160, h: 56, label, hidden: true })),
    ...chain.map((_, i): SNode => ({ id: 'c' + i, kind: 'file', x: 14 + i * 178, y: 130, w: 160, h: 44, label: 'CACHED', sub: '전의 결과를 씀', hidden: true })),
    ...chain.map((_, i): SNode => ({ id: 'r' + i, kind: 'network', x: 14 + i * 178, y: 130, w: 160, h: 44, label: '실행', sub: '다시 함', hidden: true })),
    { id: 'z1', kind: 'zone', x: 14, y: 8, w: 560, h: 116, label: '1단계: 만드는 곳 (node 이미지)', hidden: true }, { id: 'z2', kind: 'zone', x: 14, y: 140, w: 560, h: 116, label: '2단계: 최종 이미지 (nginx 이미지)', hidden: true },
    ...both.map((label, i): SNode => ({ id: 'm' + i, kind: i === 2 ? 'file' : 'layer', x: 30 + i * 180, y: 44, w: 160, h: 56, label, hidden: true })),
    { id: 'n0', kind: 'layer', x: 30, y: 178, w: 160, h: 56, label: 'FROM nginx', hidden: true }, { id: 'n1', kind: 'file', x: 390, y: 178, w: 160, h: 56, label: 'index.html', sub: 'COPY --from=build', hidden: true },
    { id: 'drop', kind: 'note', x: 610, y: 50, w: 270, h: 40, label: 'Node.js와 도구는 최종 이미지에 없음', hidden: true }, { id: 'keep', kind: 'note', x: 610, y: 184, w: 270, h: 40, label: '이것만 배포함', hidden: true },
  ],
  edges: [{ id: 'cp', from: 'm2', to: 'n1' }],
  steps: [
    { when: { view: 'cache' }, caption: { ko: '처음 빌드: 전에 만든 결과가 없으니 모든 단계를 실행합니다.', en: 'The first build runs every step.' }, show: ['s0', 's1', 's2', 's3', 's4', 'r0', 'r1', 'r2', 'r3', 'r4'], on: ['r0', 'r1', 'r2', 'r3', 'r4'] },
    { when: { view: 'cache' }, caption: { ko: '그대로 다시: 단계마다 입력을 견줍니다. 명령과 복사할 파일의 내용이 같으면 전의 결과를 씁니다. 이 견줄 값을 캐시 키라고 합니다.', en: 'The same again: equal inputs, so every step is CACHED.' }, hide: ['r0', 'r1', 'r2', 'r3', 'r4'], show: ['c0', 'c1', 'c2', 'c3', 'c4'], on: ['c0', 'c1', 'c2', 'c3', 'c4'] },
    { when: { view: 'cache' }, caption: { ko: '소스만 고침: app.txt를 복사하는 단계부터 다시 합니다. 오래 걸리는 설치는 그대로 씁니다.', en: 'Source changed: only from its COPY on.' }, hide: ['c3', 'c4'], show: ['r3', 'r4'], on: ['s3', 'r3', 'r4'] },
    { when: { view: 'cache' }, caption: { ko: '의존성을 고침: 한 단계가 무효가 되면 그 아래는 모두 무효입니다(cache invalidation). 설치도 다시 합니다.', en: 'Dependencies changed: everything after it is invalid too.' }, hide: ['c1', 'c2'], show: ['r1', 'r2'], on: ['s1', 'r1', 'r2', 'r3', 'r4'] },
    { when: { view: 'cache' }, caption: { ko: 'Dockerfile의 RUN을 고침: 명령의 글자가 달라졌으니 그 단계부터 다시 합니다. 그래서 자주 바뀌는 것을 아래에 둡니다.', en: 'A RUN line changed: from that step on. Put what changes often last.' }, hide: ['r1'], show: ['c1'], on: ['s2', 'r2', 'r3', 'r4'] },
    { when: { view: 'multi' }, caption: { ko: '1단계에서 Node.js로 페이지를 만듭니다. 만드는 도구가 필요한 곳입니다.', en: 'Stage one builds the page with Node.js.' }, show: ['z1', 'm0', 'm1', 'm2'], on: ['m0', 'm1', 'm2'] },
    { when: { view: 'multi' }, caption: { ko: '2단계는 nginx에서 새로 시작합니다. FROM이 다시 나오면 앞의 것은 이어지지 않습니다.', en: 'Stage two starts again from nginx.' }, show: ['z2', 'n0'], on: ['n0'] },
    { when: { view: 'multi' }, caption: { ko: 'COPY --from=build로 만든 파일만 가져옵니다.', en: 'COPY --from=build takes only the result.' }, show: ['n1'], on: ['m2', 'n1'], flow: ['cp'] },
    { when: { view: 'multi' }, caption: { ko: '최종 이미지는 마지막 단계뿐입니다. Node.js가 없으니 작고, 공격받을 수 있는 것도 적습니다.', en: 'Only the last stage is the image: smaller, with less to attack.' }, show: ['drop', 'keep'], on: ['n0', 'n1', 'drop', 'keep'] },
  ],
};

export const courseRegistry: Scene = {
  id: 'scene-course-registry', title: { ko: '올리고, 받고, 태그를 옮기기', en: 'Push, pull, and a tag that moves' }, w: 900, h: 300,
  nodes: [
    { id: 'z1', kind: 'zone', x: 14, y: 8, w: 250, h: 284, label: '만드는 컴퓨터' }, { id: 'z2', kind: 'zone', x: 318, y: 8, w: 264, h: 284, label: '레지스트리' }, { id: 'z3', kind: 'zone', x: 636, y: 8, w: 250, h: 284, label: '쓰는 컴퓨터' },
    { id: 'a1', kind: 'image', x: 30, y: 100, w: 218, h: 56, label: '첫 판', sub: 'sha256:1136…' }, { id: 'a2', kind: 'image', x: 30, y: 210, w: 218, h: 56, label: '고친 판', sub: 'sha256:b82f…', hidden: true },
    { id: 'tag', kind: 'user', x: 336, y: 40, w: 228, h: 40, label: '태그 page:1.0' },
    { id: 'r1', kind: 'registry', x: 336, y: 114, w: 228, h: 56, label: '첫 판', sub: 'sha256:1136…', hidden: true }, { id: 'r2', kind: 'registry', x: 336, y: 210, w: 228, h: 56, label: '고친 판', sub: 'sha256:b82f…', hidden: true },
    { id: 't1', kind: 'container', x: 652, y: 210, w: 218, h: 56, label: 'page:1.0으로 받음', sub: '고친 판이 켜짐', hidden: true }, { id: 'd1', kind: 'container', x: 652, y: 114, w: 218, h: 56, label: 'page@sha256:1136…로 받음', sub: '늘 첫 판이 켜짐', hidden: true },
    { id: 'p1', kind: 'container', x: 652, y: 40, w: 218, h: 48, label: 'page:1.0으로 받음', sub: '첫 판이 켜짐', hidden: true },
  ],
  edges: [
    { id: 'push1', from: 'a1', to: 'r1', label: 'push' }, { id: 'push2', from: 'a2', to: 'r2', label: 'push' }, { id: 'pt', from: 'tag', to: 'p1', label: 'pull' },
    { id: 'pd', from: 'r1', to: 'd1', label: 'pull' }, { id: 'pn', from: 'r2', to: 't1', label: 'pull' },
  ],
  steps: [
    { caption: { ko: '이미지를 만들고 이름 앞에 레지스트리의 주소를 붙였습니다. 아직 이 컴퓨터에만 있습니다.', en: 'An image, named with the address of the registry.' }, on: ['a1'] },
    { caption: { ko: 'docker push: 레지스트리에 없는 레이어만 올리고, 태그 1.0이 이 내용을 가리키게 합니다.', en: 'docker push sends missing layers, and points the tag at them.' }, show: ['r1'], on: ['a1', 'r1', 'tag'], flow: ['push1'] },
    { caption: { ko: 'docker pull: 다른 컴퓨터가 이름과 태그로 받습니다. 다이제스트가 같으니 같은 이미지입니다.', en: 'docker pull: the same digest, so the same image.' }, show: ['p1'], on: ['tag', 'r1', 'p1'], flow: ['pt'] },
    { caption: { ko: '고친 이미지를 같은 태그 1.0으로 다시 올립니다. 태그가 새 내용으로 옮겨 갑니다. 첫 판은 다이제스트로만 남습니다.', en: 'A changed image under the same tag: the tag moves.' }, show: ['a2', 'r2'], hide: ['p1'], on: ['a2', 'r2', 'tag'], flow: ['push2'] },
    { caption: { ko: '태그로 받으면 고친 판이, 다이제스트로 받으면 첫 판이 나옵니다. 똑같은 것이 필요하면 다이제스트를 씁니다.', en: 'By tag you get the new one; by digest, the first one.' }, show: ['t1', 'd1'], on: ['r1', 'r2', 't1', 'd1'], flow: ['pd', 'pn'] },
  ],
};

const places: [string, string, string, SNode['kind']][] = [['layer', '쓰기 레이어', '/layer', 'layer'], ['named', '이름 있는 볼륨', 'dacedu-data', 'volume'], ['anon', '이름 없는 볼륨', '3f9c…', 'volume'], ['bind', 'bind mount', '호스트의 폴더', 'file'], ['mem', 'tmpfs', '메모리', 'kernel']];
export const courseStorage: Scene = {
  id: 'scene-course-storage', title: { ko: '자료는 어디에 있고 언제 사라지나', en: 'Where data lives and when it goes' }, w: 900, h: 290,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'life', label: { ko: '① 자료의 수명', en: '1. How long data lives' } }, { v: 'mask', label: { ko: '② 빈 볼륨과 빈 폴더', en: '2. An empty volume, an empty folder' } }] }],
  nodes: [
    { id: 'c1', kind: 'container', x: 330, y: 14, w: 240, h: 56, label: '컨테이너', sub: '켜져 있음', hidden: true }, { id: 'c1s', kind: 'container', x: 330, y: 14, w: 240, h: 56, label: '컨테이너', sub: '멈춤', hidden: true },
    { id: 'c2', kind: 'container', x: 330, y: 14, w: 240, h: 56, label: '새 컨테이너', sub: '같은 명령으로 만듦', hidden: true },
    ...places.map(([id, label, sub, kind], i): SNode => ({ id, kind, x: 14 + i * 178, y: 130, w: 160, h: 56, label, sub, hidden: true })),
    ...places.map(([id], i): SNode => ({ id: id + '-gone', kind: 'zone', x: 14 + i * 178, y: 206, w: 160, h: 40, label: '사라짐', hidden: true })),
    { id: 'orphan', kind: 'note', x: 370, y: 206, w: 160, h: 40, label: '남지만 이어지지 않음', hidden: true }, { id: 'keep1', kind: 'note', x: 192, y: 206, w: 160, h: 40, label: '그대로 다시 이어짐', hidden: true }, { id: 'keep2', kind: 'note', x: 548, y: 206, w: 160, h: 40, label: '그대로 다시 이어짐', hidden: true },
    { id: 'img1', kind: 'image', x: 40, y: 40, w: 220, h: 60, label: '이미지의 폴더', sub: 'index.html, 50x.html', hidden: true }, { id: 'vol', kind: 'volume', x: 340, y: 40, w: 220, h: 60, label: '빈 볼륨', sub: '아무것도 없음', hidden: true }, { id: 'volf', kind: 'volume', x: 340, y: 40, w: 220, h: 60, label: '볼륨', sub: 'index.html, 50x.html', hidden: true }, { id: 'see1', kind: 'container', x: 640, y: 40, w: 220, h: 60, label: '컨테이너에서 보면', sub: '파일 둘', hidden: true },
    { id: 'img2', kind: 'image', x: 40, y: 180, w: 220, h: 60, label: '이미지의 폴더', sub: 'index.html, 50x.html', hidden: true }, { id: 'dir', kind: 'file', x: 340, y: 180, w: 220, h: 60, label: '호스트의 빈 폴더', sub: '아무것도 없음', hidden: true }, { id: 'see2', kind: 'container', x: 640, y: 180, w: 220, h: 60, label: '컨테이너에서 보면', sub: '비어 있음', hidden: true },
  ],
  edges: [
    ...places.map(([id]) => ({ id: 'e1' + id, from: 'c1', to: id })), ...places.filter(([id]) => id === 'named' || id === 'bind').map(([id]) => ({ id: 'e2' + id, from: 'c2', to: id })),
    { id: 'fill', from: 'img1', to: 'volf', label: '복사' }, { id: 'm1', from: 'volf', to: 'see1' }, { id: 'm2', from: 'dir', to: 'see2' },
  ],
  steps: [
    { when: { view: 'life' }, caption: { ko: '컨테이너 하나에 다섯 곳을 두고 같은 파일을 썼습니다. 쓰기 레이어만 컨테이너의 일부이고 나머지는 밖에서 이어 붙인 것(mount)입니다.', en: 'One container, five places, the same file in each.' }, show: ['c1', 'layer', 'named', 'anon', 'bind', 'mem'], on: ['c1', 'layer', 'named', 'anon', 'bind', 'mem'] },
    { when: { view: 'life' }, caption: { ko: '멈추면 tmpfs가 사라집니다. 메모리에 둔 것이기 때문입니다. 다시 켜면 빈 tmpfs가 생깁니다.', en: 'Stopping it loses the tmpfs.' }, hide: ['c1', 'mem'], show: ['c1s', 'mem-gone'], on: ['c1s', 'mem-gone'] },
    { when: { view: 'life' }, caption: { ko: 'docker rm으로 지우면 쓰기 레이어도 사라집니다. 볼륨과 호스트의 폴더는 남습니다.', en: 'docker rm loses the writable layer too.' }, hide: ['c1s', 'layer'], show: ['layer-gone'], on: ['layer-gone', 'named', 'anon', 'bind'] },
    { when: { view: 'life' }, caption: { ko: '같은 명령으로 새로 만들면 이름이나 경로를 적은 것만 다시 이어집니다. 이름 없는 볼륨은 새것이 생기고, 옛것은 이어지지 않은 채 디스크에 남습니다.', en: 'A new container gets back only what has a name or a path.' }, show: ['c2', 'orphan', 'keep1', 'keep2'], hide: ['mem-gone', 'layer-gone'], on: ['c2', 'named', 'bind', 'orphan', 'keep1', 'keep2'] },
    { when: { view: 'mask' }, caption: { ko: '이미지의 폴더에 파일이 둘 있습니다. 그 자리에 빈 볼륨을 붙이려고 합니다.', en: 'The image has two files. An empty volume goes on that folder.' }, show: ['img1', 'vol'], on: ['img1', 'vol'] },
    { when: { view: 'mask' }, caption: { ko: '비어 있는 볼륨이면 Docker가 이미지의 파일을 먼저 복사해 넣습니다. 그래서 파일이 보입니다.', en: 'Docker copies the files of the image into an empty volume.' }, hide: ['vol'], show: ['volf', 'see1'], on: ['img1', 'volf', 'see1'], flow: ['fill', 'm1'] },
    { when: { view: 'mask' }, caption: { ko: 'bind mount는 복사하지 않습니다. 호스트의 빈 폴더가 그 자리를 가려서 비어 보입니다. 이미지의 파일이 지워진 것은 아닙니다.', en: 'A bind mount copies nothing: the empty folder hides the files.' }, show: ['img2', 'dir', 'see2'], on: ['dir', 'see2'], flow: ['m2'], mark: { see2: 'warn' } },
  ],
};

export const courseCompose: Scene = {
  id: 'scene-course-compose', title: { ko: '파일에 적은 모양과 실제 모양', en: 'What the file says and what is running' }, w: 900, h: 290,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'up', label: { ko: '① up이 하는 일', en: '1. What up does' } }, { v: 'env', label: { ko: '② .env를 고치면', en: '2. After .env changes' } }] }],
  nodes: [
    { id: 'file', kind: 'file', x: 14, y: 90, w: 190, h: 56, label: 'compose.yaml', sub: '원하는 모양' }, { id: 'env', kind: 'file', x: 14, y: 190, w: 190, h: 56, label: '.env', sub: 'MESSAGE=v1', hidden: true }, { id: 'env2', kind: 'file', x: 14, y: 190, w: 190, h: 56, label: '.env', sub: 'MESSAGE=v2', hidden: true },
    { id: 'cfg', kind: 'cli', x: 264, y: 90, w: 190, h: 56, label: 'docker compose', sub: '파일과 실제를 견줌' },
    { id: 'z', kind: 'zone', x: 520, y: 8, w: 366, h: 274, label: '프로젝트 dacedu-shop' },
    { id: 'net', kind: 'network', x: 536, y: 44, w: 160, h: 50, label: '네트워크', sub: 'default', hidden: true }, { id: 'vol', kind: 'volume', x: 710, y: 44, w: 160, h: 50, label: '볼륨', sub: 'db-data', hidden: true },
    { id: 'db', kind: 'container', x: 710, y: 124, w: 160, h: 56, label: 'db', sub: 'healthy', hidden: true }, { id: 'app', kind: 'container', x: 536, y: 124, w: 160, h: 56, label: 'app', sub: 'MESSAGE=v1', hidden: true },
    { id: 'app2', kind: 'container', x: 536, y: 124, w: 160, h: 56, label: 'app (새 컨테이너)', sub: 'MESSAGE=v2', hidden: true }, { id: 'keep', kind: 'note', x: 716, y: 196, w: 150, h: 40, label: '바뀐 것이 없어 그대로', hidden: true },
  ],
  edges: [{ id: 'f', from: 'file', to: 'cfg' }, { id: 'e', from: 'env', to: 'cfg' }, { id: 'e2', from: 'env2', to: 'cfg' }, { id: 'n', from: 'cfg', to: 'net' }, { id: 'a', from: 'cfg', to: 'app' }, { id: 'a2', from: 'cfg', to: 'app2' }, { id: 'dv', from: 'vol', to: 'db' }],
  steps: [
    { when: { view: 'up' }, caption: { ko: 'docker compose up -d: 파일에 적은 모양을 읽고, 지금 있는 것과 견줍니다. 아직 아무것도 없습니다.', en: 'up reads the file and compares it with what exists: nothing yet.' }, on: ['file', 'cfg'], flow: ['f'] },
    { when: { view: 'up' }, caption: { ko: '네트워크와 볼륨부터 만듭니다. 이름 앞에 프로젝트 이름이 붙습니다.', en: 'Networks and volumes first.' }, show: ['net', 'vol'], on: ['cfg', 'net', 'vol'], flow: ['n'] },
    { when: { view: 'up' }, caption: { ko: 'app이 db를 기다리게 적었으니(depends_on) db를 먼저 켜고, 헬스체크가 healthy가 될 때까지 기다립니다.', en: 'db first, until its health check passes.' }, show: ['db'], on: ['db', 'vol'], flow: ['dv'] },
    { when: { view: 'up' }, caption: { ko: '그다음 app을 켭니다. 둘은 같은 네트워크에 있어 서비스 이름 db로 부를 수 있습니다.', en: 'Then app, on the same network.' }, show: ['app'], on: ['app', 'db', 'net'], flow: ['a'] },
    { when: { view: 'env' }, caption: { ko: '컨테이너를 만들 때 .env의 값이 app의 환경 변수로 굳었습니다.', en: 'The value of .env was fixed when app was made.' }, show: ['env', 'net', 'vol', 'db', 'app'], on: ['env', 'app'], flow: ['e', 'a'] },
    { when: { view: 'env' }, caption: { ko: '.env를 v2로 고치고 restart: 같은 컨테이너를 껐다 켤 뿐이라 여전히 v1입니다.', en: 'restart: the same container, still v1.' }, hide: ['env'], show: ['env2'], on: ['env2', 'app'], mark: { app: 'warn' } },
    { when: { view: 'env' }, caption: { ko: 'up -d: 파일과 실제를 견줘, 달라진 app만 새로 만듭니다. db는 그대로이고 볼륨의 자료도 남습니다.', en: 'up -d: only app is made again.' }, hide: ['app'], show: ['app2', 'keep'], on: ['env2', 'cfg', 'app2', 'keep'], flow: ['e2', 'a2'] },
  ],
};

export const courseTiers: Scene = {
  id: 'scene-course-tiers', title: { ko: '하나씩 더해 3-Tier까지', en: 'One service at a time, up to 3 tiers' }, w: 900, h: 270,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'grow', label: { ko: '① 하나씩 더하기', en: '1. Adding one at a time' } }, { v: 'again', label: { ko: '② 다시 배포하기', en: '2. Deploying again' } }] }],
  nodes: [
    { id: 'front', kind: 'zone', x: 170, y: 20, w: 430, h: 150, label: 'front', hidden: true }, { id: 'back', kind: 'zone', x: 420, y: 60, w: 460, h: 150, label: 'back (밖으로 못 나감)', hidden: true },
    { id: 'user', kind: 'user', x: 14, y: 84, w: 120, h: 56, label: '브라우저' },
    { id: 'web', kind: 'web', x: 190, y: 84, w: 150, h: 56, label: 'web', sub: 'nginx' }, { id: 'app', kind: 'app', x: 440, y: 84, w: 150, h: 56, label: 'app', sub: 'Node.js', hidden: true },
    { id: 'app2', kind: 'app', x: 440, y: 84, w: 150, h: 56, label: 'app (새 컨테이너)', sub: '고친 코드', hidden: true },
    { id: 'db', kind: 'db', x: 700, y: 84, w: 160, h: 56, label: 'db', sub: 'Redis: 방문 수', hidden: true }, { id: 'vol', kind: 'volume', x: 700, y: 220, w: 160, h: 44, label: '볼륨 db-data', hidden: true },
    { id: 'img', kind: 'image', x: 440, y: 220, w: 150, h: 44, label: '새 이미지', hidden: true }, { id: 'k1', kind: 'note', x: 190, y: 150, w: 150, h: 30, label: '그대로', hidden: true }, { id: 'k2', kind: 'note', x: 700, y: 150, w: 150, h: 30, label: '그대로', hidden: true },
  ],
  edges: [{ id: 'u', from: 'user', to: 'web' }, { id: 'wa', from: 'web', to: 'app' }, { id: 'wa2', from: 'web', to: 'app2' }, { id: 'ad', from: 'app', to: 'db' }, { id: 'ad2', from: 'app2', to: 'db' }, { id: 'dv', from: 'db', to: 'vol' }, { id: 'ia', from: 'img', to: 'app2' }],
  steps: [
    { when: { view: 'grow' }, caption: { ko: '1. 웹 서버 하나. nginx가 자기 페이지를 보여 줍니다.', en: '1. One web server.' }, on: ['user', 'web'], flow: ['u'] },
    { when: { view: 'grow' }, caption: { ko: '2~3. 직접 빌드한 app을 더하고, web이 요청을 app에게 넘기게 합니다(reverse proxy). 2-Tier입니다. app은 아직 db를 찾지 못합니다.', en: '2-3. An app of our own behind it: two tiers.' }, show: ['app'], on: ['web', 'app'], flow: ['u', 'wa'], mark: { app: 'warn' } },
    { when: { view: 'grow' }, caption: { ko: '4. 방문 수를 기억할 Redis를 더합니다. 3-Tier입니다. 화면, 처리, 자료를 맡은 곳이 따로 있습니다.', en: '4. Redis remembers the visits: three tiers.' }, show: ['db', 'vol'], on: ['app', 'db', 'vol'], flow: ['wa', 'ad', 'dv'], mark: { app: 'ok' } },
    { when: { view: 'grow' }, caption: { ko: '5. 네트워크를 나눕니다. web과 db는 함께 있는 네트워크가 없으니 서로 닿지 못합니다. app만 양쪽에 있습니다.', en: '5. Split networks: web and db share none.' }, show: ['front', 'back'], on: ['web', 'app', 'db'], flow: ['wa', 'ad'] },
    { when: { view: 'again' }, caption: { ko: '6. app의 코드를 고치고 새 이미지를 만듭니다. 돌고 있는 app은 아직 옛 코드입니다.', en: '6. New code, a new image. The running app is still the old one.' }, show: ['app', 'db', 'vol', 'img'], on: ['img'] },
    { when: { view: 'again' }, caption: { ko: 'up은 이미지가 달라진 app만 지우고 새로 만듭니다. web과 db는 같은 컨테이너 그대로입니다.', en: 'Only app is made again.' }, hide: ['app'], show: ['app2', 'k1', 'k2'], on: ['img', 'app2', 'k1', 'k2'], flow: ['ia'] },
    { when: { view: 'again' }, caption: { ko: '방문 수는 app이 아니라 db에 있습니다. 그래서 app을 바꿔도 이어집니다.', en: 'The visits live in db, so they go on.' }, on: ['app2', 'db', 'vol'], flow: ['ad2', 'dv'] },
  ],
};

const wells: [string, string, string, SNode['kind'], string][] = [['proc', '프로세스', '무엇이 돌고 있나', 'app', 'docker top'], ['cg', 'cgroup', '얼마나 쓰나', 'kernel', 'docker stats'], ['out', '표준 출력', '무엇이라고 적었나', 'file', 'docker logs'], ['ev', 'dockerd', '무슨 일이 있었나', 'daemon', 'docker events'], ['disk', '디스크', '얼마나 차지하나', 'volume', 'docker system df']];
export const courseWatch: Scene = {
  id: 'scene-course-watch', title: { ko: '어디를 보면 무엇을 아나', en: 'Where to look for what' }, w: 900, h: 280,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'look', label: { ko: '① 보는 곳 다섯', en: '1. Five places to look' } }, { v: 'oom', label: { ko: '② 메모리를 넘기면', en: '2. Over the memory limit' } }] }],
  nodes: [
    ...wells.map(([id, label, sub, kind], i): SNode => ({ id, kind, x: 14 + i * 178, y: 60, w: 160, h: 60, label, sub, hidden: true })),
    ...wells.map(([id, , , , cmd], i): SNode => ({ id: id + 'c', kind: 'cli', x: 14 + i * 178, y: 180, w: 160, h: 48, label: cmd, hidden: true })),
    { id: 'box', kind: 'zone', x: 30, y: 10, w: 470, h: 230, label: '컨테이너 (메모리 제한 32MB)', hidden: true }, { id: 'p1', kind: 'app', x: 60, y: 60, w: 180, h: 60, label: 'sh (PID 1)', hidden: true }, { id: 'ch', kind: 'app', x: 290, y: 60, w: 180, h: 60, label: 'tail (자식)', sub: '계속 담으려 함', hidden: true }, { id: 'chx', kind: 'zone', x: 290, y: 60, w: 180, h: 60, label: 'SIGKILL로 끝남', hidden: true },
    { id: 'ker', kind: 'kernel', x: 610, y: 60, w: 200, h: 60, label: '커널', sub: 'OOM Killer', hidden: true }, { id: 'r1', kind: 'note', x: 60, y: 150, w: 420, h: 34, label: 'sh가 자식의 코드를 그대로 돌려주면: 137', hidden: true }, { id: 'r2', kind: 'note', x: 60, y: 190, w: 420, h: 34, label: 'sh가 exit 0으로 끝나면: 0', hidden: true }, { id: 'r3', kind: 'note', x: 610, y: 150, w: 270, h: 34, label: '둘 다 원인은 메모리 부족', hidden: true },
  ],
  edges: [...wells.map(([id]) => ({ id: 'e' + id, from: id, to: id + 'c' })), { id: 'fork', from: 'p1', to: 'ch' }, { id: 'kill', from: 'ker', to: 'chx' }],
  steps: [
    { when: { view: 'look' }, caption: { ko: '컨테이너 하나를 두고 볼 곳이 다섯입니다. 저마다 다른 질문에 답합니다.', en: 'Five places, five questions.' }, show: ['proc', 'cg', 'out', 'ev', 'disk'], on: ['proc', 'cg', 'out', 'ev', 'disk'] },
    { when: { view: 'look' }, caption: { ko: 'docker top은 프로세스를, docker stats는 cgroup이 센 CPU와 메모리를 보여 줍니다. 지금의 값입니다.', en: 'top and stats: right now.' }, show: ['procc', 'cgc'], on: ['proc', 'cg', 'procc', 'cgc'], flow: ['eproc', 'ecg'] },
    { when: { view: 'look' }, caption: { ko: 'docker logs는 표준 출력에 적은 글만 보여 줍니다. docker events는 시작, 종료, OOM 같은 일을 시각과 함께 보여 줍니다. 지나간 일입니다.', en: 'logs and events: what has happened.' }, show: ['outc', 'evc'], on: ['out', 'ev', 'outc', 'evc'], flow: ['eout', 'eev'] },
    { when: { view: 'look' }, caption: { ko: 'docker system df는 이미지, 컨테이너, 볼륨, 빌드 캐시가 차지한 디스크를 보여 줍니다.', en: 'system df: the disk.' }, show: ['diskc'], on: ['disk', 'diskc'], flow: ['edisk'] },
    { when: { view: 'oom' }, caption: { ko: '컨테이너 안에 프로세스가 둘입니다. 자식인 tail이 제한보다 많은 메모리를 쓰려고 합니다.', en: 'The child wants more than the limit.' }, show: ['box', 'p1', 'ch'], on: ['p1', 'ch'], flow: ['fork'], mark: { ch: 'warn' } },
    { when: { view: 'oom' }, caption: { ko: '제한을 넘으면 커널이 그 안의 프로세스 하나를 골라 SIGKILL로 끝냅니다. 여기서는 자식이 끝났고 PID 1은 살아 있습니다.', en: 'The kernel kills one process inside: here the child.' }, hide: ['ch'], show: ['chx', 'ker'], on: ['ker', 'chx'], flow: ['kill'] },
    { when: { view: 'oom' }, caption: { ko: '컨테이너의 종료 코드는 PID 1의 것입니다. 그래서 메모리가 모자랐어도 137일 수도, 0일 수도 있습니다. OOMKilled와 제한값을 함께 봅니다.', en: 'The exit code is that of PID 1: 137 or 0.' }, show: ['r1', 'r2', 'r3'], on: ['p1', 'r1', 'r2', 'r3'] },
  ],
};

export const courseHealth: Scene = {
  id: 'scene-course-health', title: { ko: '실행 중, 정상, 쓸 수 있음', en: 'Running, healthy, usable' }, w: 900, h: 300,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'three', label: { ko: '① 저마다 보는 곳', en: '1. What each one looks at' } }, { v: 'narrow', label: { ko: '② 좁혀 가는 순서', en: '2. Narrowing it down' } }] }],
  nodes: [
    { id: 'user', kind: 'user', x: 10, y: 110, w: 110, h: 60, label: '사용자' }, { id: 'web', kind: 'web', x: 200, y: 110, w: 150, h: 60, label: 'web', sub: '실행 중' }, { id: 'app', kind: 'app', x: 450, y: 110, w: 150, h: 60, label: 'app', sub: '실행 중' }, { id: 'db', kind: 'db', x: 710, y: 110, w: 150, h: 60, label: 'db (Redis)', sub: '멈춤' },
    { id: 'run', kind: 'note', x: 200, y: 20, w: 290, h: 34, label: '실행 중: 프로세스가 살아 있나', hidden: true }, { id: 'hc', kind: 'note', x: 450, y: 215, w: 400, h: 34, label: '헬스체크: app이 자기 /health에 답하나', hidden: true }, { id: 'use', kind: 'note', x: 10, y: 260, w: 430, h: 34, label: '쓸 수 있음: 사용자의 요청이 끝까지 가나', hidden: true },
    { id: 'n1', kind: 'note', x: 10, y: 190, w: 180, h: 34, label: '1. 503이 나온다', hidden: true }, { id: 'n2', kind: 'note', x: 200, y: 215, w: 230, h: 34, label: '2. web은 넘겨 주고 있다', hidden: true }, { id: 'n3', kind: 'note', x: 450, y: 190, w: 230, h: 34, label: '3. app의 글: db를 못 찾음', hidden: true }, { id: 'n4', kind: 'note', x: 710, y: 215, w: 170, h: 34, label: '4. db가 끝나 있다', hidden: true },
  ],
  edges: [{ id: 'a', from: 'user', to: 'web' }, { id: 'b', from: 'web', to: 'app' }, { id: 'c', from: 'app', to: 'db' }],
  steps: [
    { when: { view: 'three' }, caption: { ko: '"실행 중"은 컨테이너의 프로세스가 살아 있다는 뜻입니다. web과 app이 그렇습니다.', en: 'Running: the process is alive.' }, show: ['run'], on: ['web', 'app', 'run'], mark: { db: 'warn' } },
    { when: { view: 'three' }, caption: { ko: '헬스체크는 정해 둔 명령만 봅니다. 여기서는 app이 자기 안의 /health에 물었고 ok가 나왔습니다. db는 보지 않습니다.', en: 'The health check asks only what it was told to ask.' }, show: ['hc'], on: ['app', 'hc'], mark: { app: 'ok', db: 'warn' } },
    { when: { view: 'three' }, caption: { ko: '사용자의 요청은 db까지 가야 끝납니다. 앞의 둘이 괜찮아도 여기서 막히면 못 쓰는 서비스입니다.', en: 'The request must reach db.' }, show: ['use'], on: ['user', 'web', 'app', 'db', 'use'], flow: ['a', 'b', 'c'], mark: { db: 'warn' } },
    { when: { view: 'narrow' }, caption: { ko: '먼저 사용자가 보는 것을 그대로 봅니다. 접속은 되는데 503이 나옵니다.', en: 'See what the user sees.' }, show: ['n1'], on: ['user', 'n1'], flow: ['a'] },
    { when: { view: 'narrow' }, caption: { ko: '503의 글이 app의 것이니 web은 할 일을 했습니다. web은 뺍니다.', en: 'web did its part.' }, show: ['n2'], on: ['web', 'n2'], flow: ['b'], mark: { web: 'ok' } },
    { when: { view: 'narrow' }, caption: { ko: '글을 읽습니다. app이 db라는 이름을 찾지 못했습니다.', en: 'Read the message.' }, show: ['n3'], on: ['app', 'n3'], flow: ['c'] },
    { when: { view: 'narrow' }, caption: { ko: 'db의 상태를 봅니다. 끝나 있습니다. 원인을 찾았습니다.', en: 'db has exited: found.' }, show: ['n4'], on: ['db', 'n4'], mark: { db: 'warn' } },
  ],
};

const keep: [string, string, string, SNode['kind'], string][] = [['src', '소스와 Dockerfile', '사람이 씀', 'file', 'Git에 둔다'], ['comp', 'compose.yaml', '사람이 씀', 'file', 'Git에 둔다'], ['img', '이미지', '소스에서 나옴', 'image', '다시 빌드한다'], ['vol', '볼륨, bind mount', '앱이 씀', 'volume', 'tar로 백업한다'], ['sec', '비밀값', '.env, 인증서', 'note', '따로, 잠가서 둔다']];
export const courseBackup: Scene = {
  id: 'scene-course-backup', title: { ko: '무엇을 남기고 어떻게 되살리나', en: 'What to keep, how to bring it back' }, w: 900, h: 280,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'what', label: { ko: '① 무엇을 백업하나', en: '1. What to back up' } }, { v: 'how', label: { ko: '② 되살려서 견주기', en: '2. Restore and compare' } }] }],
  nodes: [
    ...keep.map(([id, label, sub, kind], i): SNode => ({ id, kind: kind === 'note' ? 'file' : kind, x: 14 + i * 178, y: 50, w: 160, h: 60, label, sub, hidden: true })),
    ...keep.map(([id, , , , how], i): SNode => ({ id: id + 'h', kind: 'note', x: 14 + i * 178, y: 170, w: 160, h: 34, label: how, hidden: true })),
    { id: 'a', kind: 'volume', x: 20, y: 40, w: 180, h: 60, label: '원본 볼륨', hidden: true }, { id: 't', kind: 'container', x: 290, y: 40, w: 180, h: 60, label: '잠깐 쓰는 컨테이너', sub: 'tar czf', hidden: true }, { id: 'f', kind: 'file', x: 590, y: 40, w: 200, h: 60, label: 'data.tar.gz', sub: '볼륨 밖의 파일', hidden: true },
    { id: 't2', kind: 'container', x: 590, y: 180, w: 200, h: 60, label: '잠깐 쓰는 컨테이너', sub: 'tar xzf', hidden: true }, { id: 'b', kind: 'volume', x: 290, y: 180, w: 180, h: 60, label: '새 볼륨', hidden: true }, { id: 'same', kind: 'note', x: 20, y: 190, w: 200, h: 34, label: 'SHA-256이 같은가', hidden: true },
  ],
  edges: [...keep.map(([id]) => ({ id: 'e' + id, from: id, to: id + 'h' })), { id: 'x1', from: 'a', to: 't' }, { id: 'x2', from: 't', to: 'f' }, { id: 'x3', from: 'f', to: 't2' }, { id: 'x4', from: 't2', to: 'b' }],
  steps: [
    { when: { view: 'what' }, caption: { ko: '서비스 하나를 다시 세우는 데 필요한 것들입니다.', en: 'What it takes to rebuild a service.' }, show: ['src', 'comp', 'img', 'vol', 'sec'], on: ['src', 'comp', 'img', 'vol', 'sec'] },
    { when: { view: 'what' }, caption: { ko: '사람이 쓴 소스와 설정은 Git에 둡니다. 이미지는 그것으로 다시 만들 수 있습니다.', en: 'Sources go to Git; the image is rebuilt from them.' }, show: ['srch', 'comph', 'imgh'], on: ['src', 'comp', 'img', 'srch', 'comph', 'imgh'], flow: ['esrc', 'ecomp', 'eimg'] },
    { when: { view: 'what' }, caption: { ko: '앱이 쓴 자료는 다른 어디에도 없습니다. 꼭 백업할 것은 이것입니다.', en: 'What the app wrote exists nowhere else.' }, show: ['volh'], on: ['vol', 'volh'], flow: ['evol'], mark: { vol: 'warn' } },
    { when: { view: 'what' }, caption: { ko: '비밀값은 Git이나 이미지에 넣지 않습니다. 따로 보관하지 않으면 되살릴 때 서비스를 못 켭니다.', en: 'Secrets are kept apart, locked.' }, show: ['sech'], on: ['sec', 'sech'], flow: ['esec'] },
    { when: { view: 'how' }, caption: { ko: '잠깐 쓰는 컨테이너가 볼륨을 읽기 전용으로 붙이고 tar 파일 하나로 묶습니다.', en: 'A short-lived container packs the volume.' }, show: ['a', 't', 'f'], on: ['a', 't', 'f'], flow: ['x1', 'x2'] },
    { when: { view: 'how' }, caption: { ko: '원본이 아니라 새 볼륨에 풉니다. 백업이 잘못됐어도 원본은 그대로입니다.', en: 'Unpack into a new volume, never over the original.' }, show: ['t2', 'b'], on: ['f', 't2', 'b'], flow: ['x3', 'x4'] },
    { when: { view: 'how' }, caption: { ko: '두 볼륨의 파일마다 SHA-256을 견줍니다. 같아야 비로소 백업입니다.', en: 'Compare each file: only then is it a backup.' }, show: ['same'], on: ['a', 'b', 'same'], mark: { b: 'ok' } },
  ],
};

export const courseSecurity: Scene = {
  id: 'scene-course-security', title: { ko: '누가 무엇을 할 수 있나', en: 'Who can do what' }, w: 900, h: 290,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'socket', label: { ko: '① docker 그룹과 소켓', en: '1. The docker group and the socket' } }, { v: 'less', label: { ko: '② 권한을 하나씩 빼기', en: '2. Taking rights away' } }] }],
  nodes: [
    { id: 'u', kind: 'user', x: 20, y: 100, w: 160, h: 60, label: '일반 사용자', sub: 'docker 그룹', hidden: true }, { id: 's', kind: 'socket', x: 260, y: 100, w: 160, h: 60, label: 'docker.sock', sub: 'root와 docker 그룹만', hidden: true }, { id: 'd', kind: 'daemon', x: 500, y: 100, w: 160, h: 60, label: 'dockerd', sub: 'root로 돈다', hidden: true }, { id: 'h', kind: 'host', x: 730, y: 100, w: 150, h: 60, label: '이 컴퓨터 전체', hidden: true },
    { id: 'z', kind: 'note', x: 260, y: 200, w: 500, h: 34, label: '사용자의 부탁이 root의 일이 된다. 비밀번호도 묻지 않는다.', hidden: true },
    { id: 'c', kind: 'zone', x: 20, y: 20, w: 860, h: 250, label: '컨테이너', hidden: true }, { id: 'p', kind: 'app', x: 50, y: 110, w: 150, h: 60, label: '프로세스', sub: 'root (UID 0)', hidden: true }, { id: 'p2', kind: 'app', x: 50, y: 110, w: 150, h: 60, label: '프로세스', sub: 'UID 1000', hidden: true },
    { id: 'w1', kind: 'note', x: 290, y: 60, w: 560, h: 34, label: 'USER: 남의 파일에 못 쓴다', hidden: true }, { id: 'w2', kind: 'note', x: 290, y: 100, w: 560, h: 34, label: '--cap-drop ALL: root의 특별한 권한이 없다', hidden: true }, { id: 'w3', kind: 'note', x: 290, y: 140, w: 560, h: 34, label: '--read-only: 이미지의 파일을 못 바꾼다', hidden: true }, { id: 'w4', kind: 'note', x: 290, y: 180, w: 560, h: 34, label: 'no-new-privileges: 실행 중에 권한이 늘지 않는다', hidden: true }, { id: 'w0', kind: 'note', x: 290, y: 220, w: 560, h: 34, label: 'seccomp, AppArmor: 처음부터 켜져 있다', hidden: true },
  ],
  edges: [{ id: 'e1', from: 'u', to: 's' }, { id: 'e2', from: 's', to: 'd' }, { id: 'e3', from: 'd', to: 'h' }],
  steps: [
    { when: { view: 'socket' }, caption: { ko: '소켓은 root와 docker 그룹만 쓸 수 있습니다. 그룹에 든 사용자는 sudo 없이 docker를 씁니다.', en: 'Members of the docker group use the socket without sudo.' }, show: ['u', 's'], on: ['u', 's'], flow: ['e1'] },
    { when: { view: 'socket' }, caption: { ko: '부탁을 받는 dockerd는 root입니다. 호스트의 어느 폴더든 컨테이너에 붙일 수 있습니다.', en: 'dockerd runs as root.' }, show: ['d', 'h'], on: ['d', 'h'], flow: ['e2', 'e3'], mark: { d: 'warn' } },
    { when: { view: 'socket' }, caption: { ko: '그래서 docker 그룹은 root와 같은 권한입니다. 소켓을 컨테이너에 붙이면 그 컨테이너도 같습니다.', en: 'So the group is as good as root.' }, show: ['z'], on: ['u', 'z'], mark: { u: 'warn' } },
    { when: { view: 'less' }, caption: { ko: '아무것도 정하지 않으면 컨테이너의 프로세스는 root입니다. 다만 커널의 두 장치는 처음부터 켜져 있습니다.', en: 'By default: root, with seccomp and AppArmor on.' }, show: ['c', 'p', 'w0'], on: ['p', 'w0'], mark: { p: 'warn' } },
    { when: { view: 'less' }, caption: { ko: '일반 사용자로 바꿉니다. 가장 먼저 할 일입니다.', en: 'First: a plain user.' }, hide: ['p'], show: ['p2', 'w1'], on: ['p2', 'w1'] },
    { when: { view: 'less' }, caption: { ko: '특별한 권한을 빼고 파일 시스템을 읽기 전용으로 합니다. 막는 것이 서로 다릅니다.', en: 'Drop capabilities, make the root read-only.' }, show: ['w2', 'w3'], on: ['w2', 'w3'] },
    { when: { view: 'less' }, caption: { ko: '실행 중에 권한이 늘어나는 길도 막습니다. 하나가 뚫려도 다른 것이 남습니다.', en: 'And no way to gain rights later.' }, show: ['w4'], on: ['p2', 'w4'], mark: { p2: 'ok' } },
  ],
};

const road = ['읽기', '배포', '견주기', '고치기', '고장', '백업', '검토', '설명'];
export const courseFinal: Scene = {
  id: 'scene-course-final', title: { ko: '과제의 순서와 그다음', en: 'The task, and what comes next' }, w: 900, h: 260,
  params: [{ id: 'view', label: { ko: '장면', en: 'View' }, options: [{ v: 'road', label: { ko: '① 과제의 순서', en: '1. The steps' } }, { v: 'next', label: { ko: '② 서버가 세 대가 되면', en: '2. With three servers' } }] }],
  nodes: [
    ...road.map((label, i): SNode => ({ id: 'r' + i, kind: i === 7 ? 'user' : 'file', x: 10 + i * 111, y: 95, w: 88, h: 52, label, hidden: true })),
    { id: 'one', kind: 'host', x: 20, y: 90, w: 200, h: 70, label: '서버 한 대', sub: 'Docker, Compose', hidden: true }, { id: 'boss', kind: 'daemon', x: 360, y: 90, w: 200, h: 70, label: 'Kubernetes', sub: '원하는 상태를 지킨다', hidden: true },
    ...[0, 1, 2].map((i): SNode => ({ id: 'n' + i, kind: 'host', x: 690, y: 15 + i * 82, w: 180, h: 60, label: `서버 ${i + 1}`, sub: i === 1 ? '고장' : '컨테이너들', hidden: true })),
  ],
  edges: [...[0, 1, 2, 3, 4, 5, 6].map((i) => ({ id: 'e' + i, from: 'r' + i, to: 'r' + (i + 1) })), { id: 'grow', from: 'one', to: 'boss' }, ...[0, 1, 2].map((i) => ({ id: 'k' + i, from: 'boss', to: 'n' + i }))],
  steps: [
    { when: { view: 'road' }, caption: { ko: '켜기 전에 파일을 읽어 구조를 말하고, 켠 다음 화면과 명령이 같은지 견줍니다.', en: 'Read, deploy, compare.' }, show: ['r0', 'r1', 'r2'], on: ['r0', 'r1', 'r2'], flow: ['e0', 'e1'] },
    { when: { view: 'road' }, caption: { ko: '고쳐서 다시 배포하고, 일부러 고장 내서 찾아 봅니다.', en: 'Change it, break it, find it.' }, show: ['r3', 'r4'], on: ['r3', 'r4'], flow: ['e2', 'e3'] },
    { when: { view: 'road' }, caption: { ko: '자료를 백업하고 되살린 다음, 보안 설정을 검토합니다. 끝으로 왜 그렇게 되는지 자기 말로 설명합니다.', en: 'Back up, restore, review, explain.' }, show: ['r5', 'r6', 'r7'], on: ['r5', 'r6', 'r7'], flow: ['e4', 'e5', 'e6'] },
    { when: { view: 'next' }, caption: { ko: '여기까지는 서버 한 대의 일입니다. 그 서버가 고장 나면 모두 멈춥니다.', en: 'All this is one server.' }, show: ['one'], on: ['one'] },
    { when: { view: 'next' }, caption: { ko: '서버가 여러 대이면 어느 서버에 켤지, 서로 어떻게 찾을지를 정할 것이 필요합니다. Kubernetes가 그 일을 합니다.', en: 'Something must decide where things run.' }, show: ['boss', 'n0', 'n1', 'n2'], on: ['boss', 'n0', 'n1', 'n2'], flow: ['grow', 'k0', 'k1', 'k2'] },
    { when: { view: 'next' }, caption: { ko: '한 대가 고장 나면 거기 있던 것을 남은 서버에 다시 켭니다. 컨테이너와 이미지는 이 과정에서 배운 그대로입니다.', en: 'One fails: its containers start elsewhere.' }, on: ['boss', 'n0', 'n2'], flow: ['k0', 'k2'], mark: { n1: 'warn', n0: 'ok', n2: 'ok' } },
  ],
};
