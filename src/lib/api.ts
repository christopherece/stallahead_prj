import type { Stall } from '../types';

export interface Me {
  email: string | null;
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

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError("You seem to be offline. Nothing was lost, so try again when you're connected.", 0);
  }
  const body = (await response.json().catch(() => null)) as (T & { error?: string; fields?: Record<string, string> }) | null;
  if (!response.ok || body === null)
    throw new ApiError(body?.error ?? 'Something went wrong. Try again soon.', response.status, body?.fields);
  return body;
}

const postJson = (path: string, body: unknown) =>
  call<{ ok: true }>(path, {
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

export async function saveStall(
  stall: unknown,
  photo: Blob | null,
  options: { id?: string; removePhoto?: boolean } = {},
): Promise<Stall> {
  const form = new FormData();
  form.set('stall', JSON.stringify(stall));
  if (photo) form.set('photo', photo, 'photo.jpg');
  if (options.removePhoto) form.set('removePhoto', 'yes');
  const result = await call<{ stall: Stall }>(options.id ? `/api/stalls/${encodeURIComponent(options.id)}` : '/api/stalls', {
    method: options.id ? 'PUT' : 'POST',
    body: form,
  });
  return result.stall;
}
