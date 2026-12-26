// Error → troubleshooting entry matcher (content/troubleshooting/*.yaml `match` regexes).
import { get } from '../lib/api';
import { matching } from './troubleMatch';

export interface Trouble { id: string; area: string; title: { ko: string; en?: string }; symptom: string; match?: string[]; causes: string[]; checks: { label: string; cmd: string; action?: string }[]; fixes: string[]; refs: string[]; learn?: string[]; lab?: any }
let cache: Trouble[] = [];
export const loadTrouble = async () => { if (!cache.length) cache = await get<Trouble[]>('/content/troubleshooting').catch(() => []); return cache; };
export const matchTrouble = (error: string, log = ''): Trouble | null => matching(cache, error, log)[0] ?? null;
