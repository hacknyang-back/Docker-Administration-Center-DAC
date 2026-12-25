// Live stats for one container (CPU, memory vs limit, net, block I/O, PIDs).
import { useState } from 'react';
import { useWs, fmtBytes } from '../lib/api';
import { Card, Spark, Meter, Cmd, RealBadge } from './ui';
import { q } from '../../../../packages/actions/registry';

export function useStats(id: string | null, keep = 60) {
  const [s, setS] = useState<any[]>([]);
  useWs(id ? `/stats/${encodeURIComponent(id)}` : null, (m) => { if (m.t) setS((x) => [...x.slice(-(keep - 1)), m]); }, () => `/stats/${encodeURIComponent(id!)}`);
  return s;
}

export function StatsPanel({ id, limit }: { id: string; limit?: number }) {
  const s = useStats(id);
  const last = s[s.length - 1];
  const prev = s[s.length - 2];
  const rate = (k: (x: any) => number) => (last && prev ? Math.max(0, (k(last) - k(prev)) / ((last.t - prev.t) / 1000)) : 0);
  return (
    <div className="grid g2">
      <Card title="CPU %" extra={<RealBadge />}><Spark data={s.map((x) => x.cpu)} label="CPU (100% = 코어 1개)" fmt={(v) => v.toFixed(1) + '%'} height={90} /></Card>
      <Card title="메모리">
        <Spark data={s.map((x) => x.mem)} label="사용량" fmt={fmtBytes} height={70} color="#9333EA" />
        {last && <><div className="row small mt"><span>{fmtBytes(last.mem)} / {limit ? fmtBytes(last.limit) : `${fmtBytes(last.limit)} (호스트 전체 · 제한 없음)`}</span></div><Meter pct={(100 * last.mem) / last.limit} label="memory" /></>}
        <p className="small muted mt">제한(--memory)을 넘으면 커널 OOM Killer가 프로세스를 종료합니다 → Exit 137, OOMKilled=true.</p>
      </Card>
      <Card title="네트워크 I/O"><Spark data={s.map((_, i) => (i && s[i - 1] ? Math.max(0, (s[i].net.rx - s[i - 1].net.rx) / ((s[i].t - s[i - 1].t) / 1000)) : 0))} label="수신 B/s" fmt={(v) => fmtBytes(v) + '/s'} color="#D97706" height={60} />
        {last && <div className="small muted">누적 RX {fmtBytes(last.net.rx)} · TX {fmtBytes(last.net.tx)} · TX {fmtBytes(rate((x) => x.net.tx))}/s</div>}</Card>
      <Card title="Block I/O · PIDs">{last && <div className="small">읽기 {fmtBytes(last.blk.r)} · 쓰기 {fmtBytes(last.blk.w)} · 프로세스 {last.pids}</div>}<Cmd cmd={`docker container stats ${q(id)}`} /></Card>
    </div>
  );
}
