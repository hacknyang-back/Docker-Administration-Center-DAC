// Security & Trust: what was verified, with which tools, what was found and fixed — and what was NOT verified.
// Data: GET /api/security/assurance = content/security/assurance.json + a live SHA-256 check of the running code against it.
// Nothing is scanned from here; the record is produced by scripts/security-scan.sh and the tests (docs/SECURITY_ASSURANCE_REPORT.md).
import { ExternalLink } from 'lucide-react';
import { useApi } from '../lib/api';
import { tr, useT } from '../lib/i18n';
import { Badge, Callout, Card, ErrorState, KV, Kpi, PageHead, PageSkeleton, Section } from '../components/ui';

type St = 'PASS' | 'FAIL' | 'NOT TESTED' | 'N/A' | 'BLOCKED' | 'RETEST REQUIRED' | 'DEFERRED' | 'MITIGATED' | 'ACCEPTED RISK';
type Tool = { name: string; version: string; ref?: string };
type Check = { id: string; area: string; title: string; tools: Tool[]; status: St; date: string; what: string; result: string; found: string; fixed: string; notTested: string };
type PCheck = { id: string; title: string; status: St; how: string; result: string };
type Finding = { id: string; title: string; category: string; severity: string; risk: string; fixed: boolean | null; fixedIn: string; retest: St; retestHow: string; limits: string };
type Residual = { title: string; status: St; why: string };
/** A release after the verified commit: its own file list and the checks run on its changes (the full checks above stay those of verifiedCommit). */
type Release = { version: string; tag: string; date: string; basedOn: string; sourceFiles: number; sourceDigest: string; changes: string; checks: { name: string; result: string }[]; notRerun: string };
type Record = {
  product: string; version: string; verifiedCommit: string; verifiedAt: string; sourceDigest: string; environment: string; scope: string; openCritical: number;
  verdict: { title: string; text: string; conditions: string[] }; checks: Check[]; productChecks: PCheck[]; findings: Finding[]; residual: Residual[];
  statusMeaning: { [k in St]?: string }; reverify: string[]; documents: string[]; release?: Release;
  current: { version: string; files: number; changedCount: number; missingCount: number; changed: string[]; missing: string[]; matches: boolean;
    release: { files: number; changedCount: number; missingCount: number; matches: boolean } | null };
};

const KIND: { [k in St]: 'ok' | 'err' | 'warn' | 'info' | undefined } = {
  PASS: 'ok', FAIL: 'err', 'RETEST REQUIRED': 'err', MITIGATED: 'info', 'ACCEPTED RISK': 'warn', BLOCKED: 'warn', 'NOT TESTED': 'warn', DEFERRED: 'warn', 'N/A': undefined,
};
const ORDER: St[] = ['PASS', 'FAIL', 'RETEST REQUIRED', 'MITIGATED', 'ACCEPTED RISK', 'BLOCKED', 'NOT TESTED', 'DEFERRED', 'N/A'];
const ran = (s: St) => !['NOT TESTED', 'N/A', 'BLOCKED', 'DEFERRED'].includes(s);
const S = ({ s }: { s: St }) => <Badge kind={KIND[s]}>{s}</Badge>;
const count = (xs: { status: St }[]) => ORDER.map((s) => [s, xs.filter((x) => x.status === s).length] as const).filter(([, n]) => n > 0);

export default function Trust() {
  useT();
  const { data: r, error, reload } = useApi<Record>('/security/assurance');
  const { data: refs } = useApi<{ id: string; url: string }[]>('/content/references');
  if (error) return <div className="page"><PageHead page="trust" /><ErrorState error={error} onRetry={reload} /></div>;
  if (!r) return <PageSkeleton />;
  const url = (id?: string) => refs?.find((x) => x.id === id)?.url;
  const age = Math.floor((Date.now() - Date.parse(r.verifiedAt)) / 86_400_000);
  const ranN = r.checks.filter((c) => ran(c.status)).length;
  const c = r.current;
  return (
    <div className="page trust">
      <PageHead page="trust" />

      {c.matches
        ? <Callout kind="ok" title={tr('지금 실행 중인 코드가 이 기록의 검증 대상과 같습니다', 'The code running now is the code this record verified')}>
            {tr(`검증 때 기록한 소스 파일 ${c.files}개의 SHA-256이 모두 일치합니다 (이 화면을 열 때마다 다시 계산).`, `All ${c.files} source files recorded at verification match by SHA-256 (recomputed on every visit).`)}</Callout>
        : c.release?.matches && r.release
        ? <Callout kind="info" title={tr(`지금 실행 중인 코드는 릴리스 v${r.release.version} 파일과 같습니다 — 아래 공통 보안 검사 결과는 검증 커밋 ${r.verifiedCommit} 기준입니다`, `The code running now is release v${r.release.version} — the common checks below describe verified commit ${r.verifiedCommit}`)}>
            {tr(`릴리스 파일 ${c.release.files}개의 SHA-256이 모두 일치합니다(열 때마다 다시 계산). 검증 커밋 이후 바뀐 범위와 이 릴리스에서 다시 실행한 검사는 아래 "릴리스 무결성"에 있습니다.`, `All ${c.release.files} release files match by SHA-256 (recomputed on every visit). What changed since the verified commit and what was re-run for this release is under "Release integrity" below.`)}</Callout>
        : <Callout kind="warn" title={tr('검증 이후 코드가 바뀌었습니다 — 아래 결과는 이전 코드 기준입니다', 'The code changed after verification — results below describe the earlier code')}>
            {tr(`변경 ${c.changedCount}개 · 없음 ${c.missingCount}개 · 버전 ${r.version} → ${c.version}. 다시 검증하기 전에는 이 결과를 현재 버전의 보증으로 보지 마세요.`,
              `${c.changedCount} changed, ${c.missingCount} missing, version ${r.version} → ${c.version}. Do not read these results as covering the current version until it is re-verified.`)}
            {c.changed.length > 0 && <div className="small mono mt">{c.changed.join(', ')}</div>}</Callout>}
      <p className="small muted">{tr('비교하는 것은 목록에 있는 소스 파일입니다. 브라우저에 열리는 빌드된 화면(dist/web)과 node_modules는 비교하지 않습니다.', 'Only the listed source files are compared, not the built page in your browser (dist/web) nor node_modules.')}</p>
      {age > 90 && <Callout kind="warn" title={tr(`마지막 검증 후 ${age}일이 지났습니다`, `${age} days since the last verification`)}>{tr('의존성 취약점 DB와 악성코드 서명은 매일 바뀝니다. 다시 검사하세요.', 'Vulnerability and malware databases change daily. Re-run the checks.')}</Callout>}

      <Section title={tr('검증 현황 요약', 'Summary')} />
      <div className="kpis">
        <Kpi label={tr('실제 실행한 공통 검사', 'Common checks actually run')} value={`${ranN} / ${r.checks.length}`} sub={tr('미실행·차단은 완료로 세지 않음', 'Not run / blocked are not counted')} />
        {count(r.checks).map(([s, n]) => <Kpi key={s} label={s} value={n} sub={r.statusMeaning[s]} tone={KIND[s] === 'ok' ? 'ok' : KIND[s] === 'err' ? 'err' : KIND[s] ? 'warn' : undefined} />)}
        <Kpi label={tr('미해결 중대 위험', 'Open critical risks')} value={r.openCritical} tone={r.openCritical ? 'err' : 'ok'} sub={tr('인증 우회·임의 명령·비밀 유출·데이터 파괴', 'auth bypass, arbitrary command, secret leak, data destruction')} />
      </div>
      <div className="grid g2 mt">
        <Card title={tr('검증 대상', 'What was verified')}>
          <KV rows={[[tr('제품', 'Product'), r.product], [tr('버전', 'Version'), r.version], [tr('검증 대상 커밋', 'Verified commit'), <code key="c">{r.verifiedCommit}</code>],
            [tr('최종 검사', 'Last checked'), new Date(r.verifiedAt).toLocaleString()], [tr('환경', 'Environment'), r.environment],
            [tr('소스 SHA-256 (검증 기록 · SHA256SUMS)', 'Source SHA-256 (verified record · SHA256SUMS)'), <code key="d" className="small" style={{ wordBreak: 'break-all' }}>{r.sourceDigest}</code>]]} />
        </Card>
        <Card title={tr('배포 적합성 — 범위와 제한', 'Fitness for release — scope and limits')}>
          <p><b>{r.verdict.title}</b></p>
          <p className="small">{r.verdict.text}</p>
          <ul className="small">{r.verdict.conditions.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="small muted">{r.scope}</p>
        </Card>
      </div>

      {r.release && <Card className="mt" title={tr(`릴리스 무결성 — v${r.release.version}`, `Release integrity — v${r.release.version}`)} extra={<Badge kind="info">{tr(`기준 검증 커밋 ${r.release.basedOn}`, `based on ${r.release.basedOn}`)}</Badge>}>
        <KV rows={[[tr('태그 · 일자', 'Tag · date'), <span key="t"><code>{r.release.tag}</code> · {r.release.date}</span>], [tr('검증 커밋 이후 바뀐 범위', 'Changed since the verified commit'), r.release.changes],
          [tr('릴리스 소스 SHA-256', 'Release source SHA-256'), <span key="d" className="small"><code style={{ wordBreak: 'break-all' }}>{r.release.sourceDigest}</code> {tr(`(파일 ${r.release.sourceFiles}개 목록의 해시)`, `(hash of the ${r.release.sourceFiles}-file list)`)}</span>],
          [tr('이 릴리스에서 실행한 검사', 'Checks run for this release'), <ul key="c" className="small" style={{ margin: 0, paddingLeft: 18 }}>{r.release.checks.map((x) => <li key={x.name}><b>{x.name}</b> — {x.result}</li>)}</ul>],
          [tr('다시 실행하지 않은 검사', 'Not re-run'), r.release.notRerun]]} />
        <p className="small muted">{tr('SHA-256은 파일이 손상·변경되지 않았는지 확인하는 값이며 배포자를 증명하는 서명이 아닙니다.', 'SHA-256 shows the files are unchanged; it is not a signature proving who published them.')}</p>
      </Card>}

      <Section title={tr('공통 보안 검증 10개 분야', 'Ten common security checks')} />
      <div className="trust-list">
        <div className="trust-row trust-headrow" aria-hidden="true"><span>ID</span><span>{tr('검사', 'Check')}</span><span>{tr('사용 도구', 'Tools')}</span><span>{tr('결과', 'Result')}</span><span>{tr('검증 일자', 'Date')}</span></div>
        {r.checks.map((x) => (
          <details key={x.id} className="trust-item">
            <summary className="trust-row"><span className="mono">{x.id}</span><span><b>{x.area}</b> <span className="muted small">{x.title}</span></span>
              <span className="small">{x.tools.map((t) => `${t.name} ${t.version}`).join(', ')}</span><span><S s={x.status} /></span><span className="small mono">{x.date}</span></summary>
            <div className="trust-detail small">
              <KV rows={[[tr('무엇을 검사했나', 'What was checked'), x.what], [tr('도구와 버전', 'Tools and versions'), <span key="t">{x.tools.map((t, i) => {
                const u = url(t.ref); return <span key={t.name}><span className="nowrap">{u ? <a href={u} target="_blank" rel="noreferrer">{t.name} <ExternalLink size={11} aria-hidden="true" /></a> : t.name} {t.version}</span>{i < x.tools.length - 1 && ' · '}</span>; // break between tools, not inside one
              })}</span>], [tr('실제 결과', 'Result'), x.result], [tr('발견한 문제', 'Findings'), x.found], [tr('수정과 재검사', 'Fix and re-check'), x.fixed], [tr('검증하지 못한 부분', 'Not verified'), x.notTested]]} />
            </div>
          </details>
        ))}
      </div>

      <Section title={tr('DAC 특화 검증', 'DAC-specific checks')} />
      <div className="table-wrap"><table className="t"><thead><tr><th>ID</th><th>{tr('항목', 'Item')}</th><th>{tr('결과', 'Result')}</th><th>{tr('방법과 근거', 'How and evidence')}</th></tr></thead>
        <tbody>{r.productChecks.map((x) => <tr key={x.id}><td className="mono small nowrap">{x.id}</td><td><b>{x.title}</b></td><td><S s={x.status} /></td><td className="small">{x.how}<div className="muted">{x.result}</div></td></tr>)}</tbody></table></div>

      <Section title={tr('발견 사항과 보완 이력', 'Findings and remediation')} />
      <div className="table-wrap"><table className="t"><thead><tr><th>ID</th><th>{tr('문제', 'Issue')}</th><th>{tr('위험', 'Risk')}</th><th>{tr('수정', 'Fixed')}</th><th>{tr('재검사', 'Re-check')}</th><th>{tr('남은 제한', 'Remaining limits')}</th></tr></thead>
        <tbody>{r.findings.map((f) => <tr key={f.id}><td className="mono small nowrap">{f.id}</td><td><b>{f.title}</b><div className="small muted">{f.category} · {f.severity}</div></td><td className="small">{f.risk}</td>
          <td className="small">{f.fixed === null ? <Badge>{tr('수정 불필요', 'No fix needed')}</Badge> : f.fixed ? <Badge kind="ok">{tr('수정됨', 'Fixed')}</Badge> : <Badge kind="warn">{tr('미수정', 'Open')}</Badge>}<div className="muted">{f.fixedIn}</div></td>
          <td className="small"><S s={f.retest} /><div className="muted">{f.retestHow}</div></td><td className="small">{f.limits}</td></tr>)}</tbody></table></div>

      <Section title={tr('남은 위험과 검증하지 못한 항목', 'Residual risks and what was not verified')} />
      <div className="table-wrap"><table className="t"><tbody>{r.residual.map((x) => <tr key={x.title}><td><S s={x.status} /></td><td><b>{x.title}</b><div className="small muted">{x.why}</div></td></tr>)}</tbody></table></div>

      <div className="grid g2 mt2">
        <Card title={tr('상태의 뜻', 'What each status means')}><KV rows={ORDER.map((s) => [<S key={s} s={s} />, r.statusMeaning[s] ?? ''])} /></Card>
        <Card title={tr('직접 다시 검증하기', 'Re-verify it yourself')}>
          <ul className="small mono">{r.reverify.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="small">{tr('공개 문서', 'Public documents')}: {r.documents.map((d) => <code key={d} className="small">{d} </code>)}</p>
          <p className="small muted">{tr('보안 검사는 이 화면에서 실행되지 않습니다. 내부 원본 로그와 인증정보는 공개 기록에 포함하지 않습니다.', 'No scanner runs from this page. Raw internal logs and credentials are not part of the public record.')}</p>
        </Card>
      </div>
    </div>
  );
}
