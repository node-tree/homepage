import { useEffect, useState } from 'react';

export const RAW = 'https://raw.githubusercontent.com/node-tree/claude-code-logs/main';
export const DAY = 86_400_000;
export const INK = '#131313';
export const GRAYS = ['#161616', '#525252', '#8D8D8D', '#C6C6C6'];
export interface Model { id: string; name: string; seat: string; role: string; stages: string[]; note?: string; lead?: boolean }
export interface Flow { key: string; name: string; who: string }
export interface HookGroup { event: string; name: string; hooks: { id: string; desc: string }[] }
export interface Schedule { id: string; name: string; where: string; loaded: boolean; kind: string; intervalSec?: number; times?: { h: number; m: number; wd?: number; md?: number }[] }
export interface Project { name: string; count: number; dates: string[] }
export interface Verdict { windowDays: number; total: number; byLens: { lens: string; pass: number; rework: number }[]; days: { date: string; pass: number; rework: number }[] }
export interface Share {
  windowDays: number; claudeOut: number; codexOut: number; codexShare: number; target: number[]; activeFrom: string;
  runs: { claudeSessions: number; codexExec: number; codexDirect: number };
  days: { date: string; claude: number; codex: number }[];
  limits: { claude: { used: number; elapsed: number } | null; codex: { used: number; elapsed: number } | null } | null;
}
export type RecStatus = '대기' | '적용' | '보류' | '기각';
export interface SystemData { lastUpdated?: string; recStatus?: Record<string, RecStatus>; models: { claude: Model[]; codex: Model[]; cli: Record<string, string> }; flow: Flow[]; share: Share; hooks: HookGroup[]; schedules: Schedule[]; verdicts: Verdict; workspace: { projects: Project[] } }
export interface Session { sessionId: string; startTime: string; durationSeconds: number; modelTier: string; projectName: string; toolCallCount: number }
export interface IndexData { lastUpdated?: string; sessions: Session[] }
export interface ToolDef { id: string; name: string; type: 'skill' | 'mcp' | 'plugin' | 'agent'; desc: string }
export interface AgentsData { lastUpdated?: string; agents: ToolDef[] }
export interface TeamsData { lastUpdated?: string; teams: { id: string; name: string }[] }
export interface Rec { id?: string; name: string; desc: string; reason: string; url?: string; apply?: { how: string; steps: string[]; cost: string; replaces: string; trial: string; risk: string } }
export interface RecsData { lastUpdated?: string; month?: string; recommendations: { teamId: string; teamName: string; items: Rec[] }[] }
export interface Resource<T> { data: T | null; failed: boolean; checked: number | null; received: number | null }

type Check = (v: unknown) => boolean;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str: Check = v => typeof v === 'string';
const num: Check = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const percent: Check = v => num(v) && (v as number) <= 100;
const count: Check = v => num(v) && Number.isInteger(v);
const bool: Check = v => typeof v === 'boolean';
const array = (test: Check): Check => v => Array.isArray(v) && v.every(test);
const optional = (test: Check): Check => v => v === undefined || test(v);
const nullable = (test: Check): Check => v => v === null || test(v);
const shape = (fields: Record<string, Check>): Check => v => obj(v) && Object.entries(fields).every(([key, test]) => test(v[key]));
const date: Check = v => typeof v === 'string' && Number.isFinite(Date.parse(v));
const model = shape({ id: str, name: str, seat: str, role: str, stages: array(str), note: optional(str), lead: optional(bool) });
const verdictCount = { pass: count, rework: count };
const limit = nullable(shape({ used: percent, elapsed: percent }));
const checks: Record<string, Check> = {
  'system.json': shape({
    lastUpdated: optional(date),
    recStatus: optional(obj),
    models: shape({ claude: array(model), codex: array(model), cli: v => obj(v) && Object.values(v).every(str) }),
    flow: array(shape({ key: str, name: str, who: str })),
    share: shape({ windowDays: count, claudeOut: num, codexOut: num, codexShare: percent, target: v => Array.isArray(v) && v.length === 2 && v.every(percent) && v[0] <= v[1], activeFrom: date,
      runs: shape({ claudeSessions: count, codexExec: count, codexDirect: count }), days: array(shape({ date, claude: num, codex: num })), limits: nullable(shape({ claude: limit, codex: limit })) }),
    hooks: array(shape({ event: str, name: str, hooks: array(shape({ id: str, desc: str })) })),
    schedules: array(v => shape({ id: str, name: str, where: v => v === 'mac' || v === 'cloud', loaded: bool, kind: v => ['interval', 'calendar', 'always', 'login'].includes(String(v)), intervalSec: optional(num), times: optional(array(shape({ h: v => count(v) && (v as number) < 24, m: v => count(v) && (v as number) < 60, wd: optional(v => count(v) && (v as number) < 7), md: optional(v => count(v) && (v as number) >= 1 && (v as number) <= 31) }))) })(v) && obj(v) && (v.kind !== 'interval' || (typeof v.intervalSec === 'number' && v.intervalSec > 0))),
    verdicts: shape({ windowDays: count, total: count, byLens: array(shape({ lens: str, ...verdictCount })), days: array(shape({ date, ...verdictCount })) }),
    workspace: shape({ projects: array(shape({ name: str, count, dates: array(date) })) }),
  }),
  'index.json': shape({ lastUpdated: optional(date), sessions: array(shape({ sessionId: str, startTime: date, durationSeconds: num, modelTier: str, projectName: str, toolCallCount: count })) }),
  'agents.json': shape({ lastUpdated: optional(date), agents: array(shape({ id: str, name: str, type: v => ['skill', 'mcp', 'plugin', 'agent'].includes(String(v)), desc: str })) }),
  'teams.json': shape({ lastUpdated: optional(date), teams: array(shape({ id: str, name: str })) }),
  'recommendations.json': shape({ lastUpdated: optional(date), month: optional(v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)), recommendations: array(shape({ teamId: str, teamName: str, items: array(shape({ id: optional(str), name: str, desc: str, reason: str, url: optional(str), apply: optional(shape({ how: str, steps: array(str), cost: str, replaces: str, trial: str, risk: str })) })) })) }),
};

export function validate(file: string, value: unknown): boolean { return checks[file]?.(value) ?? false; }
export function normalizeResource(file: string, value: unknown): unknown {
  if (file !== 'system.json' || !obj(value) || !obj(value.recStatus)) return value;
  return { ...value, recStatus: Object.fromEntries(Object.entries(value.recStatus).filter(([, status]) =>
    typeof status === 'string' && ['대기', '적용', '보류', '기각'].includes(status))) };
}
export function useResource<T>(file: string): Resource<T> {
  const [state, setState] = useState<Resource<T>>({ data: null, failed: false, checked: null, received: null });
  useEffect(() => {
    let stopped = false;
    let active: AbortController | null = null;
    const refresh = async () => {
      if (active) return;
      const controller = new AbortController();
      active = controller;
      const timeout = window.setTimeout(() => controller.abort(), 20_000);
      try {
        const response = await fetch(`${RAW}/${file}?t=${Date.now()}`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('source');
        const data = normalizeResource(file, await response.json());
        if (!validate(file, data)) throw new Error('shape');
        if (!stopped) setState({ data: data as T, failed: false, checked: Date.now(), received: Date.now() });
      } catch {
        if (!stopped) setState(previous => ({ ...previous, failed: true, checked: Date.now() }));
      } finally {
        window.clearTimeout(timeout);
        active = null;
      }
    };
    void refresh();
    const interval = window.setInterval(refresh, 60_000);
    return () => { stopped = true; window.clearInterval(interval); active?.abort(); };
  }, [file]);
  return state;
}

export function useMobile(maxWidth = 700) {
  const [mobile, setMobile] = useState(() => window.matchMedia(`(max-width: ${maxWidth}px)`).matches);
  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${maxWidth}px)`);
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [maxWidth]);
  return mobile;
}
export function cleanSymbols(text: string) { return text.replace(/[\u2013\u2014]/g, ' ').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ''); }
export function clean(text: string) { return cleanSymbols(text).replace(/\s+/g, ' ').trim(); }
export function stamp(value: string | number | null | undefined) {
  if (!value) return '미확인';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d) : '미확인';
}
export function kstDay(time: number) { return new Date(time + 9 * 3_600_000).toISOString().slice(0, 10); }
export function dayStart(date: string) { return Date.parse(`${date}T00:00:00+09:00`); }
export function daysEnding(end: string, length: number) { return Array.from({ length }, (_, i) => kstDay(dayStart(end) - (length - i - 1) * DAY)); }
export function safeURL(value?: string) {
  try { const url = new URL(value || ''); return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined; } catch { return undefined; }
}
