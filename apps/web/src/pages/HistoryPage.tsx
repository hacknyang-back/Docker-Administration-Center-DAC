import { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { useApi, fmtAgo } from '../lib/api';
import { jobDrawer } from '../lib/state';
import { PageHead, Card, Badge, Empty, Cmd, SearchBox, FilterChips, usePaged, ErrorState } from '../components/ui';
import { t, tr, useT, L } from '../lib/i18n';
import { ACTIONS } from '../../../../packages/actions/registry';
import { outcome } from '../components/actions';

const KIND: Record<string, 'ok' | 'err' | 'warn' | 'info'> = { success: 'ok', failed: 'err', cancelled: 'warn', interrupted: 'warn', running: 'info', queued: 'info' };
export default function HistoryPage() {
  useT();
  const { data, error, reload } = useApi<any[]>('/jobs?limit=300', 5000);
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const all = data ?? [];
  const is = (j: any, k: string) => !k || j.status === k;
  const rows = all.filter((j) => is(j, st) && (!q || (j.title + j.action + j.cli).toLowerCase().includes(q.toLowerCase())));
  const { view, pager } = usePaged(rows, 50);
  return (
    <div className="page">
      <PageHead page="history" actions={<button className="btn" onClick={reload}><RotateCw />{t('c.refresh')}</button>} />
      <Card pad={false}>
        <div className="toolbar">
          <SearchBox value={q} onChange={setQ} placeholder={tr('작업 이름, 작업 ID, 명령으로 검색', 'Search action name, ID or command')} />
          {/* one chip per job status (same choices as before), empty statuses hidden unless selected */}
          <FilterChips value={st} onChange={setSt} label={tr('상태 필터', 'Status filter')} options={[
            { k: '', label: t('f.all'), n: all.length },
            ...Object.keys(KIND).map((k) => ({ k, label: k === 'success' ? t('f.success') : k === 'failed' ? t('f.failed') : k, n: all.filter((j) => j.status === k).length, tone: KIND[k] }))
              .filter((o) => o.n > 0 || o.k === st)]} />
        </div>
        {error && !data ? <ErrorState error={error} onRetry={reload} /> : <div className="table-wrap flush"><table className="t stack"><thead><tr><th>{tr('시각', 'When')}</th><th>{tr('작업', 'Action')}</th><th>{tr('상태', 'Status')}</th><th>{tr('권한', 'Privilege')}</th><th>{tr('명령', 'Command')}</th><th className="num">{tr('소요', 'Duration')}</th></tr></thead><tbody>
          {!data && [0, 1, 2].map((i) => <tr key={i}><td colSpan={6}><span className="skel" style={{ height: 16, width: `${70 - i * 12}%` }} /></td></tr>)}
          {view.map((j) => <tr key={j.id} onClick={() => jobDrawer.set(j.id)} style={{ cursor: 'pointer' }}>
            <td className="small nowrap muted" data-label={tr('시각', 'When')}>{fmtAgo(j.started_at)}</td>
            <td className="cell-name"><button type="button" className="linkish" onClick={(e) => { e.stopPropagation(); jobDrawer.set(j.id); }} title={tr('전체 로그 보기', 'Open full log')}><b>{L(ACTIONS[j.action]?.title) || j.title}</b></button><div className="small muted mono">{j.action}</div></td>
            <td data-label={tr('상태', 'Status')}><Badge kind={KIND[j.status]}>{j.status}</Badge>{['cancelled', 'interrupted'].includes(j.status) && <div className="small muted">{outcome(j.status, j.action, { rm: / --rm\b/.test(j.cli), detach: / -d\b/.test(j.cli) })}</div>}</td><td data-label={tr('권한', 'Privilege')}>{j.privilege === 'root' ? <Badge kind="warn">sudo</Badge> : <span className="small muted">user</span>}</td>
            <td style={{ maxWidth: 420 }} data-label={tr('명령', 'Command')}><code className="small ellipsis" style={{ display: 'block' }} title={j.cli}>{j.cli}</code></td>
            <td className="small nowrap num" data-label={tr('소요', 'Duration')}>{j.ended_at ? ((j.ended_at - j.started_at) / 1000).toFixed(1) + 's' : '—'}</td></tr>)}
        </tbody></table>
        {data && !all.length && <Empty title={tr('기록이 없습니다', 'No history yet')}><p>{tr('DAC에서 작업을 실행하면 실제 명령과 결과가 여기에 쌓입니다.', 'Actions you run in DAC appear here with their real command and result.')}</p></Empty>}
        {data && all.length > 0 && !rows.length && <div className="state"><h3>{tr('조건에 맞는 기록이 없습니다', 'No entries match')}</h3><button className="btn sm" onClick={() => { setQ(''); setSt(''); }}>{tr('검색·필터 초기화', 'Reset search and filter')}</button></div>}
        </div>}
        {pager}
      </Card>
      <p className="small muted mt">{tr('기록은', 'History is stored in')} <code>~/.local/share/dac/dac.db</code>{tr('(SQLite)에 저장됩니다. 줄을 누르면 전체 로그를 볼 수 있어요.', ' (SQLite). Click a row to open its full log.')}</p>
      <Cmd cmd={'sqlite3 ~/.local/share/dac/dac.db "select action,status,cli from jobs order by started_at desc limit 5"'} />
    </div>
  );
}
