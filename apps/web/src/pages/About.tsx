import { useApi } from '../lib/api';
import { tr, useT } from '../lib/i18n';
import { useStatus } from '../lib/state';
import { Card, KV, DockMark } from '../components/ui';

export default function About() {
  useT();
  const { data: meta } = useApi<{ version: string; node: string }>('/meta');
  const s = useStatus();
  return (
    <div className="page">
      <header className="card about-hero">
        <DockMark className="about-logo" />
        <div>
          <div className="about-byline">HackNyang DAC {meta && <span>· v{meta.version}</span>}</div>
          <h1>Docker Administration Center</h1>
          <p className="lead">{tr('실제 Docker Engine을 설치·관리·운영하고, 그 구조와 변화를 확인하는 관리 센터', 'Install, manage and operate a real Docker Engine, and see its structure and changes as they happen.')}</p>
        </div>
      </header>
      <div className="grid g2 mt">
        <Card title={tr('버전 정보', 'Versions')}><KV rows={[
          ['DAC', meta?.version], ['Docker Engine', s?.version?.Version ?? '—'], ['Engine API', s?.apiVersion ?? '—'],
          ['Compose', s?.compose ?? '—'], ['Buildx', s?.buildx ?? '—'], ['Node.js', meta?.node],
        ]} /></Card>
        <Card title={tr('만든 방식', 'How DAC works')}><ul className="small">
          <li>{tr('운영 작업은 Docker CLI와 Engine API를 사용하며, 실행할 명령을 함께 표시합니다.', 'Operations use the Docker CLI and Engine API. DAC shows the corresponding commands.')}</li>
          <li>{tr('기술 설명은 Docker 공식 문서를 기준으로 합니다. 참조 목록은 ', 'Technical guidance follows the official Docker documentation. Sources are listed in ')}<code>content/references.yaml</code>{tr('에서 관리합니다.', '.')}</li>
          <li>{tr('기본 접속은 로컬 주소와 접속 토큰을 사용합니다. sudo 비밀번호는 저장하지 않습니다. ', 'DAC uses a loopback address and access token by default. It does not store sudo passwords. ')}<a href="#/trust">{tr('보안 검증 현황', 'Security verification')}</a></li>
          <li>React · Fastify · CodeMirror · xterm.js · Lucide · Pretendard · JetBrains Mono</li>
          <li><a href="/hn/NOTICE">HackNyang Shared Foundation 1.3.0</a> · <a href="/hn/LICENSE">Apache-2.0</a></li>
        </ul></Card>
        <Card title={tr('상표 안내', 'Trademarks')}><p className="small">{tr('Docker 및 Docker 로고는 Docker, Inc.의 상표 또는 등록 상표입니다. DAC는 독립적인 교육용 도구이며 Docker, Inc.와 제휴하거나 보증받은 제품이 아닙니다.', 'Docker and the Docker logo are trademarks or registered trademarks of Docker, Inc. DAC is an independent educational tool and is not affiliated with or endorsed by Docker, Inc.')}</p></Card>
        <Card title={tr('독 · DAC 마스코트', 'Dock · DAC mascot')}><p className="small">{tr('청록색 큐브를 든 독이 DAC 실습을 안내합니다. 현재 이미지는 HackNyang 브랜드 시트의 참고본을 사용한 임시 버전입니다.', 'Dock guides DAC labs with a cyan cube. The current image is a provisional rendering from the HackNyang brand sheet.')}</p></Card>
      </div>
    </div>
  );
}
