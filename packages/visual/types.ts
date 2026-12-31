// Scene definition format (22.2): elements + steps, rendered by apps/web ScenePlayer.
export type Kind = 'user' | 'cli' | 'plugin' | 'socket' | 'daemon' | 'containerd' | 'shim' | 'runc' | 'kernel' | 'registry' | 'image' | 'layer' | 'container' | 'network' | 'volume' | 'host' | 'file' | 'cat' | 'db' | 'web' | 'app' | 'firewall' | 'pkg' | 'note' | 'zone';
export interface T { ko: string; en?: string }
export interface SNode { id: string; x: number; y: number; w?: number; h?: number; label: string; sub?: string; kind: Kind; hidden?: boolean }
export interface SEdge { id: string; from: string; to: string; label?: string; dashed?: boolean; blocked?: boolean; off?: number } // blocked: a way that does not work, with a cross on it (name it in `on`, never in `flow`); off: shift sideways (px) so two opposite edges between the same nodes stay apart
export interface SStep {
  caption: T;
  on?: string[];          // highlighted nodes (others dimmed)
  flow?: string[];        // animated edges
  show?: string[];        // nodes/edges made visible from this step on
  hide?: string[];        // nodes/edges hidden from this step on
  mark?: Record<string, 'ok' | 'err' | 'warn' | 'new'>;
  when?: Record<string, string>; // only for these param values
  cmd?: string;
}
export interface Scene { id: string; title: T; w: number; h: number; nodes: SNode[]; edges: SEdge[]; steps: SStep[]; params?: { id: string; label: T; options: { v: string; label: T }[] }[]; refs?: string[] }
