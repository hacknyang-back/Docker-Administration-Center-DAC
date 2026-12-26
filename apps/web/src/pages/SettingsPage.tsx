import { useState } from 'react';
import { useApi, put, post } from '../lib/api';
import { forget } from '../lib/session';
import { toast } from '../lib/state';
import { HN, useLook } from '../lib/hn-react';
import { setLang, tr, useT } from '../lib/i18n';
import { PageHead, Card, Field, KV, Badge, Cmd, Callout } from '../components/ui';
import { helperWarning } from '../components/actions';
import { q } from '../../../../packages/actions/registry';
import { isLoopback } from '../../../../packages/lint/exposure';

const logout = (all: boolean) => post('/logout', { all }).then(forget, (e) => toast('err', e.message));

export default function SettingsPage() {
  const { data, reload } = useApi<any>('/settings');
  const { data: meta } = useApi<any>('/meta');
  const { t, lang } = useT();
  const { design, choice, setDesign, setTheme } = useLook();
  const [port, setPort] = useState<string>('');
  return (
    <div className="page">
      <PageHead page="settings" />
      <div className="grid g2">
        <Card title="화면">
          <div className="form-grid">
            <Field label="언어"><select className="input" value={lang} onChange={(e) => { setLang(e.target.value as any); put('/settings', { lang: e.target.value }); }}><option value="ko">한국어</option><option value="en">English</option></select></Field>
            <Field label={t('look.design')}><select className="input" value={design} onChange={async (e) => { if (!(await setDesign(e.target.value as HN.Design))) toast('err', tr('디자인 파일을 받지 못해 쓰던 디자인을 그대로 둡니다.', 'The file of this design could not be loaded, so the design stays as it was.')); }}>{HN.getDesigns().map((d) => <option key={d} value={d}>{t(`look.${d}`)}</option>)}</select></Field>
            <Field label="밝기"><select className="input" value={choice} onChange={(e) => { setTheme(e.target.value as any); put('/settings', { theme: e.target.value }); }}><option value="system">시스템 설정 따름</option><option value="light">라이트</option><option value="dark">다크</option></select></Field>
          </div>
          <p className="small muted">애니메이션은 OS의 "동작 줄이기" 설정을 따릅니다 (prefers-reduced-motion).</p>
        </Card>
        <Card title="연결">
          <KV rows={[['주소', data?.host ? <code>{data.host}{isLoopback(data.host) ? ' (고정 — 외부 접속 불가)' : ''}</code> : '—'], ['포트', <code>{data?.port}</code>], ['작업 폴더', <code>{data?.workspace}</code>], ['데이터', <code>{meta?.dataDir}</code>]]} />
          <div className="row mt"><input className="input mono" style={{ width: 120 }} placeholder={String(data?.port ?? 8002)} value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} />
            <button className="btn" disabled={!port || +port < 1024 || +port > 65535} onClick={async () => { await put('/settings', { port: +port }); toast('ok', `포트 ${port} 저장 — DAC를 다시 시작하면 적용됩니다`); reload(); }}>포트 변경</button></div>
          {data?.host && !isLoopback(data.host) && <Callout kind="warn" title="다른 컴퓨터에서도 접속할 수 있는 주소로 열려 있습니다">환경 변수 DAC_HOST 로 정한 주소입니다. 이 화면을 쓸 수 있는 사람은 Docker로 이 컴퓨터의 root 권한을 얻을 수 있고, 연결은 암호화되지 않습니다. DAC_HOST 를 지우고 다시 시작하세요.</Callout>}
          <p className="small muted">DAC는 따로 정하지 않으면 127.0.0.1에만 열리고, 접속 토큰과 Origin 검사를 사용합니다. 접속 정보는 이 브라우저의 이 주소·포트에만 저장되어 실습 컨테이너의 웹 화면으로 전송되지 않습니다.</p>
          <div className="row mt"><button className="btn" onClick={() => logout(false)}>로그아웃</button><button className="btn" onClick={() => logout(true)}>모든 브라우저에서 로그아웃</button></div>
          <p className="small muted">열어 둔 웹 터미널도 닫힙니다. 진행 중인 작업은 계속됩니다. 다시 접속하려면 실행 터미널의 접속 주소가 필요합니다.</p>
        </Card>
        <Card title="관리자 권한 처리" extra={data && <Badge kind={data.helper === 'installed' ? 'ok' : 'info'}>{data.helper === 'installed' ? 'Helper 사용' : '비밀번호 방식'}</Badge>}>
          {data?.helper === 'installed'
            ? <p className="small">고정된 작업만 허용하는 Helper가 sudoers에 등록되어 있어 비밀번호 없이 실행됩니다.</p>
            : <p className="small">설치·서비스 제어 같은 root 작업마다 sudo 비밀번호를 묻습니다. 비밀번호는 그 작업에만 쓰고 저장·기록하지 않습니다.</p>}
          {helperWarning(data?.helperInfo)}
          <KV rows={[['이 DAC의 helper', <>{data?.helperInfo?.sha256 ? <code title={data.helperInfo.sha256}>v{meta?.version} · SHA-256 {data.helperInfo.sha256.slice(0, 12)}…</code> : '확인하지 못함'} {data?.helperInfo?.release && <Badge kind="ok">릴리스와 같음</Badge>}</>],
            ['설치본', data ? ({ different: '다름 (사용 안 함)', unsafe: '소유자·권한 문제 (사용 안 함)', not_allowed: '이 사용자에게 허용되지 않음' } as Record<string, string>)[data.helperInfo?.problem] ?? (data.helper === 'installed' ? '이 DAC의 helper와 같음 · root만 수정 가능' : '없음') : '—']]} />
          <p className="small muted">이 확인은 업데이트 뒤 남은 옛 helper나 손상된 파일을 찾습니다. 같은 사용자로 실행되는 악성 프로그램까지 막지는 못합니다.</p>
          <Callout kind="info" title="선택: 비밀번호 없이 쓰기">아래 명령은 DAC Helper(허용된 작업 목록만 실행)를 설치합니다. 되돌리려면 <code>--remove</code>.</Callout>
          <Cmd cmd={`cd ${meta?.root ? q(meta.root) : '<DAC 폴더>'}\nsudo ./privileged/setup-helper.sh\n# 제거: sudo ./privileged/setup-helper.sh --remove`} />
        </Card>
        <Card title="DAC 실행 정보"><KV rows={[['버전', meta?.version], ['Node.js', meta?.node], ['설치 위치', <code>{meta?.root}</code>]]} /><Cmd cmd={'./run.sh            # 실행 (브라우저 자동 열기)\n./run.sh --port 7490\n./run.sh --no-browser'} /></Card>
      </div>
    </div>
  );
}
