import { beforeEach, expect, it, vi } from 'vitest';
import { exampleStalls } from '../dev/exampleStalls';
import { ApiError, checkStall, reportStall, saveStall } from './api';
import { writeSaved } from './deviceStore';
import { addOrKeep, checkOrKeep, readUnsent, reportOrKeep, sendUnsent, withUnsent } from './outbox';

const saved = vi.hoisted(() => new Map<string, unknown>());
vi.mock('./deviceStore', () => ({
  readSaved: async (key: string) => saved.get(key),
  writeSaved: vi.fn(async (key: string, value: unknown) => (saved.set(key, value), true)),
}));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  checkStall: vi.fn(),
  reportStall: vi.fn(),
  saveStall: vi.fn(),
}));

const stall = exampleStalls()[0]!;
const offline = new ApiError('offline', 0);
const allFail = (error: Error) => {
  for (const fn of [checkStall, reportStall, saveStall]) vi.mocked(fn).mockReset().mockRejectedValue(error);
};
beforeEach(() => {
  saved.clear();
  allFail(offline);
});

it('keeps things done without signal and sends them later, in order', async () => {
  expect(await checkOrKeep('a', 'sold_out')).toBe('saved');
  expect(await reportOrKeep('a', 'gone', '')).toBe('saved');
  expect(await addOrKeep('new-id', { name: 'Eggs' }, null)).toBe('saved');
  expect((await sendUnsent()).sent).toBe(0);
  expect(await readUnsent()).toHaveLength(3);

  vi.mocked(checkStall).mockResolvedValue(stall);
  vi.mocked(reportStall).mockResolvedValue({ ok: true });
  vi.mocked(saveStall).mockResolvedValue(stall);
  expect(await sendUnsent()).toMatchObject({ sent: 3, signedOut: false });
  expect(vi.mocked(saveStall).mock.calls.at(-1)![2]).toEqual({ newId: 'new-id' });
  expect(await readUnsent()).toEqual([]);
});

it('sends once when two sends overlap', async () => {
  await checkOrKeep('a', 'sold_out');
  vi.mocked(checkStall).mockReset().mockResolvedValue(stall);
  const results = await Promise.all([sendUnsent(), sendUnsent()]);
  expect(results.map((r) => r.sent)).toEqual([1, 0]);
  expect(checkStall).toHaveBeenCalledTimes(1);
});

it('keeps only the latest check of each stall', async () => {
  await checkOrKeep('a', 'sold_out');
  await checkOrKeep('b', 'sold_out');
  await checkOrKeep('a', 'in_stock');
  expect((await readUnsent()).map((i) => i.kind === 'check' && [i.stallId, i.check])).toEqual([['b', 'sold_out'], ['a', 'in_stock']]);
});

it('never loses a new stall: it waits for sign-in, or says what was wrong', async () => {
  await addOrKeep('new-id', { name: 'Eggs' }, null);
  allFail(new ApiError('Sign in first.', 401));
  expect((await sendUnsent()).signedOut).toBe(true);
  allFail(new ApiError('Busy', 503));
  await sendUnsent();
  allFail(new ApiError('Some details need fixing.', 400));
  await sendUnsent();
  expect(await readUnsent()).toMatchObject([{ id: 'new-id', problem: 'Some details need fixing.' }]);
});

it('drops a check for a stall that has gone', async () => {
  await checkOrKeep('a', 'sold_out');
  allFail(new ApiError('Gone', 404));
  await sendUnsent();
  expect(await readUnsent()).toEqual([]);
});

it('does not keep refusals, and says so when the phone cannot save', async () => {
  allFail(new ApiError('Too many', 429));
  await expect(checkOrKeep('a', 'sold_out')).rejects.toThrow('Too many');
  expect(await readUnsent()).toEqual([]);
  allFail(offline);
  vi.mocked(writeSaved).mockResolvedValueOnce(false);
  await expect(checkOrKeep('a', 'sold_out')).rejects.toThrow(/couldn't save/);
});

it('shows an unsent check straight away, unless someone has checked since', async () => {
  await checkOrKeep(stall.id, 'sold_out');
  const unsent = await readUnsent();
  expect(withUnsent([stall], unsent)[0]!.stock).toBe('sold_out');
  const newer = { ...stall, checkedAt: new Date(Date.now() + 60_000).toISOString() };
  expect(withUnsent([newer], unsent)[0]).toBe(newer);
});
