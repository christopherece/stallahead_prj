import type { ReportReason, Stall, StockCheck } from '../types';
import { ApiError, checkStall, reportStall, saveStall } from './api';
import { readSaved, writeSaved } from './deviceStore';

/** Things done without signal, waiting to be sent. */
export type Unsent = { id: string } & (
  | { kind: 'check'; stallId: string; check: StockCheck; at: string }
  | { kind: 'report'; stallId: string; reason: ReportReason; note: string }
  /** The id becomes the stall's id, so sending it twice can't add it twice. */
  | { kind: 'add'; draft: { name: string }; photo: Blob | null; problem?: string }
);

const KEY = 'unsent';
const LIMIT = 50;

/** Runs one job at a time, across tabs too where the browser allows it. */
const chains = new Map<string, Promise<unknown>>();
function oneAtATime<T>(name: string, job: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request(name, job) as Promise<T>;
  const next = (chains.get(name) ?? Promise.resolve()).then(job, job);
  chains.set(name, next);
  return next;
}

export const readUnsent = async () => (await readSaved<Unsent[]>(KEY)) ?? [];

const change = (edit: (list: Unsent[]) => Unsent[]) =>
  oneAtATime('unsent-list', async () => writeSaved(KEY, edit(await readUnsent())));

export const discardUnsent = (id: string) => change((list) => list.filter((item) => item.id !== id));

async function keep(item: Unsent): Promise<void> {
  let full = false;
  const saved = await change((list) => {
    // Only the latest check of a stall matters.
    const rest = item.kind === 'check' ? list.filter((i) => i.kind !== 'check' || i.stallId !== item.stallId) : list;
    full = rest.length >= LIMIT;
    return full ? list : [...rest.filter((i) => i.id !== item.id), item];
  });
  if (!saved || full) throw new Error("You're offline, and this phone couldn't save it for later. Try again with signal.");
  void navigator.storage?.persist?.().catch(() => undefined);
}

const noSignal = (error: unknown) => error instanceof ApiError && error.status === 0;

/** Each of these sends now if it can. "saved" means it will be sent later. */
export async function checkOrKeep(stallId: string, check: StockCheck): Promise<Stall | 'saved'> {
  const at = new Date().toISOString();
  try {
    return await checkStall(stallId, check, at);
  } catch (error) {
    if (!noSignal(error)) throw error;
    await keep({ id: crypto.randomUUID(), kind: 'check', stallId, check, at });
    return 'saved';
  }
}

export async function reportOrKeep(stallId: string, reason: ReportReason, note: string): Promise<'sent' | 'saved'> {
  try {
    await reportStall(stallId, reason, note);
    return 'sent';
  } catch (error) {
    if (!noSignal(error)) throw error;
    await keep({ id: crypto.randomUUID(), kind: 'report', stallId, reason, note });
    return 'saved';
  }
}

export async function addOrKeep(id: string, draft: { name: string }, photo: Blob | null): Promise<Stall | 'saved'> {
  try {
    return await saveStall(draft, photo, { newId: id });
  } catch (error) {
    if (!noSignal(error)) throw error;
    await keep({ id, kind: 'add', draft, photo });
    return 'saved';
  }
}

export interface SendResult {
  sent: number;
  stalls: Stall[];
  signedOut: boolean;
}

export function sendUnsent(): Promise<SendResult> {
  return oneAtATime('unsent-sending', async () => {
    const result: SendResult = { sent: 0, stalls: [], signedOut: false };
    for (const item of await readUnsent()) {
      if (item.kind === 'add' && item.problem) continue;
      try {
        if (item.kind === 'check') result.stalls.push(await checkStall(item.stallId, item.check, item.at));
        else if (item.kind === 'report') await reportStall(item.stallId, item.reason, item.note);
        else result.stalls.push(await saveStall(item.draft, item.photo, { newId: item.id }));
        await discardUnsent(item.id);
        result.sent += 1;
      } catch (error) {
        const { status, message } = error as ApiError;
        if (status === 0) break; // Still no signal.
        if (status >= 500 || status === 429) continue; // Try again next time.
        if (status === 401) result.signedOut = true;
        else if (item.kind === 'add')
          await change((list) => list.map((i) => (i.id === item.id ? { ...item, problem: message } : i)));
        else await discardUnsent(item.id); // For example, the stall has since been removed.
      }
    }
    return result;
  });
}

/** Shows unsent stock checks as if they had already gone through. */
export function withUnsent(stalls: Stall[], unsent: Unsent[]): Stall[] {
  const checks = new Map(unsent.flatMap((i) => (i.kind === 'check' ? [[i.stallId, i] as const] : [])));
  if (checks.size === 0) return stalls;
  return stalls.map((stall) => {
    const item = checks.get(stall.id);
    if (!item || item.at <= stall.checkedAt) return stall;
    return { ...stall, checkedAt: item.at, stock: item.check === 'still_right' ? stall.stock : item.check };
  });
}
