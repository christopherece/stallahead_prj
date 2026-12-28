import type { AdminStall, ReportReason, Stall, StockCheck } from '../types';

export interface Me {
  email: string | null;
  isAdmin: boolean;
  stallIds: string[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Weak signal can leave a request hanging, so give up and treat it as offline. */
async function call<T>(path: string, init?: RequestInit, seconds = 15): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, signal: AbortSignal.timeout(seconds * 1000) });
  } catch {
    throw new ApiError("You seem to be offline. Nothing was lost, so try again when you're connected.", 0);
  }
  const body = (await response.json().catch((error: Error) => {
    if (error.name !== 'SyntaxError') throw new ApiError('The signal dropped out. Try again.', 0);
    return null;
  })) as (T & { error?: string; fields?: Record<string, string> }) | null;
  if (!response.ok || body === null)
    throw new ApiError(body?.error ?? 'Something went wrong. Try again soon.', response.status, body?.fields);
  return body;
}

const postJson = <T = { ok: true }>(path: string, body: unknown) =>
  call<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Development also shows labelled examples. Real builds leave them out completely. */
export async function loadStalls(): Promise<Stall[]> {
  const { stalls } = await call<{ stalls: Stall[] }>('/api/stalls');
  if (import.meta.env.DEV) {
    const { exampleStalls } = await import('../dev/exampleStalls');
    return [...stalls, ...exampleStalls()];
  }
  return stalls;
}

export const loadMe = () => call<Me>('/api/me');
export const requestCode = (email: string) => postJson('/api/sign-in/code', { email });
export const signIn = (email: string, code: string) => postJson('/api/sign-in', { email, code });
export const signOut = () => postJson('/api/sign-out', {});

const stallPath = (id: string) => `/api/stalls/${encodeURIComponent(id)}`;

export const checkStall = async (id: string, check: StockCheck, at: string) =>
  (
    await postJson<{ stall: Stall }>(`${stallPath(id)}/check`, {
      check,
      secondsAgo: Math.max(0, (Date.now() - Date.parse(at)) / 1000),
    })
  ).stall;
export const reportStall = (id: string, reason: ReportReason, note: string) =>
  postJson(`${stallPath(id)}/reports`, { reason, note });

export const loadAdminStalls = async () => (await call<{ stalls: AdminStall[] }>('/api/admin/stalls')).stalls;
export type AdminAction = 'hide' | 'show' | 'keep' | 'remove';
export const adminAct = (id: string, action: AdminAction) =>
  postJson(`/api/admin/stalls/${encodeURIComponent(id)}/${action}`, {});

export async function saveStall(
  stall: unknown,
  photo: Blob | null,
  options: { id?: string; newId?: string; removePhoto?: boolean } = {},
): Promise<Stall> {
  const form = new FormData();
  form.set('stall', JSON.stringify(stall));
  if (options.newId) form.set('id', options.newId);
  if (photo) form.set('photo', photo, 'photo.jpg');
  if (options.removePhoto) form.set('removePhoto', 'yes');
  const result = await call<{ stall: Stall }>(options.id ? stallPath(options.id) : '/api/stalls', {
    method: options.id ? 'PUT' : 'POST',
    body: form,
  }, 60);
  return result.stall;
}
