// A part of the screen that throws takes only itself down: the menu, the rest of the page and unsaved text stay.
import { Component, type ReactNode } from 'react';
import { RotateCw } from 'lucide-react';
import { tr } from '../lib/i18n';
import { Callout } from './ui';

interface Props { /** What the content depends on (the address, the edited text): when it changes, it is tried again. */ at: string; /** Said instead of "this page". */ what?: string; children: ReactNode }
interface State { at: string; error: Error | null }
/** The page's code is gone or changed on the server (DAC was updated): trying again needs the whole app anew. */
export const isLoadError = (e: Error) => /dynamically imported module|module script failed|preload CSS/i.test(e.message);

export class Boundary extends Component<Props, State> {
  state: State = { at: this.props.at, error: null };
  static getDerivedStateFromError(e: unknown): Partial<State> { return { error: e instanceof Error ? e : new Error(String(e)) }; }
  static getDerivedStateFromProps(p: Props, s: State): Partial<State> | null { return p.at === s.at ? null : { at: p.at, error: null }; }
  render() {
    const { error } = this.state; if (!error) return this.props.children;
    const again = () => (isLoadError(error) ? location.reload() : this.setState({ error: null }));
    return <div className="mb" role="alert"><Callout kind="err" title={this.props.what ? tr(`${this.props.what}: 표시할 수 없습니다`, `${this.props.what} cannot be shown`) : tr('이 화면을 표시하지 못했습니다', 'This page could not be shown')}>
      <p className="small">{tr('화면에만 생긴 오류입니다. Docker에는 영향이 없습니다.', 'Only the screen failed. Docker is not affected.')}</p>
      <code className="small" style={{ overflowWrap: 'anywhere' }}>{error.message.slice(0, 500)}</code>
      <div className="row mt"><button className="btn sm" onClick={again}><RotateCw />{tr('다시 시도', 'Retry')}</button>{!this.props.what && <a className="btn sm" href="#/containers">{tr('컨테이너 목록', 'Containers')}</a>}</div>
    </Callout></div>;
  }
}
