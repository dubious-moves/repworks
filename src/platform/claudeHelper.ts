// The helper on this computer that asks Claude Code (PLAN.md §5.342, scripts/explain/helper.ts), over localhost: an HTTPS
// page may call it once the browser has the user's leave, as the local explorer (§5.21).
import { localAddress } from '../core/explorer/providers.ts';
import type { ClaudeAsk } from '../core/explain/run.ts';
import type { Limits } from '../core/explain/limits.ts';
import { OfflineModeError } from './offline.ts';

export const HELPER_ADDRESS = 'localhost:9338';
export const HELPER_MODELS = ['sonnet', 'opus', 'haiku'] as const;
export type HelperModel = (typeof HELPER_MODELS)[number];

export interface HelperInfo {
  version: string;
  plan?: string;
  limits?: Limits;
}
export interface HelperAnswer {
  answer: unknown;
  model: string;
  ms: number;
  limits?: Limits;
}

type Said = { ok: true } | { ok: false; kind: string; message: string };

async function ask<T>(address: string, path: string, init: RequestInit): Promise<T> {
  const at = localAddress(address);
  if (!at) throw new Error('No address for the helper.');
  let said: (Said & Record<string, unknown>) | undefined;
  try {
    const res = await fetch(at + path, { ...init, cache: 'no-store' });
    said = (await res.json()) as typeof said;
  } catch (e) {
    if ((e as Error).name === 'AbortError' || e instanceof OfflineModeError) throw e;
    throw new Error(`The helper doesn’t answer at ${at}. Start it on this PC, in the repworks folder: node scripts/explain/helper.ts`);
  }
  if (!said || typeof said.ok !== 'boolean') throw new Error(`${at} is not the helper.`);
  if (!said.ok) throw new Error(said.message);
  return said as T;
}

export const helperInfo = (address: string): Promise<HelperInfo> => ask(address, '/info', {});

export const askHelper = (address: string, q: ClaudeAsk & { model: HelperModel }, signal: AbortSignal): Promise<HelperAnswer> =>
  ask(address, '/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q), signal });
