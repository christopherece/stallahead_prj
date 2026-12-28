import type { CodeRow, ReportRow, StallRow, Store, User } from './store';

/** Keeps everything in memory. For tests and `npm run dev:demo` only; it forgets on restart. */
export function memoryStore(): Store {
  const stalls = new Map<string, StallRow>();
  const reports: ReportRow[] = [];
  const codes = new Map<string, CodeRow>();
  const users = new Map<string, User>();
  const sessions = new Map<string, { user: User; expiresAt: number }>();
  const hits = new Map<string, { windowStart: number; count: number }>();
  const visible = () => [...stalls.values()].filter((s) => s.hiddenAt === null);

  return {
    listStalls: async () => visible(),
    getStall: async (id) => visible().find((s) => s.id === id),
    addStall: async (row) => void stalls.set(row.id, row),
    changeStall: async (id, changes) => void stalls.set(id, { ...stalls.get(id)!, ...changes }),
    stallIdsAddedBy: async (userId) => visible().filter((s) => s.createdBy === userId).map((s) => s.id),
    photoBytesTotal: async () => [...stalls.values()].reduce((sum, s) => sum + s.photoBytes, 0),

    addReport: async (row) => void reports.push(row),
    openReports: async () =>
      reports.filter((r) => r.resolvedAt === null).reverse().map((report) => ({ report, stall: stalls.get(report.stallId)! })),
    resolveReports: async (stallId, now) =>
      reports.filter((r) => r.stallId === stallId).forEach((r) => (r.resolvedAt ??= now)),
    getStallForAdmin: async (id) => [...stalls.values()].find((s) => s.id === id && s.removedAt === null),
    newestStalls: async () => visible().sort((a, b) => b.createdAt - a.createdAt),
    hiddenStalls: async () => [...stalls.values()].filter((s) => s.hiddenAt !== null && s.removedAt === null),

    saveCode: async (email, codeHash, expiresAt) => void codes.set(email, { codeHash, expiresAt, attempts: 0 }),
    async countCodeAttempt(email) {
      const row = codes.get(email);
      if (row) row.attempts += 1;
      return row && { ...row };
    },
    async useCode(email, codeHash, now) {
      const row = codes.get(email);
      if (!row || row.codeHash !== codeHash || row.expiresAt <= now) return false;
      row.expiresAt = 0;
      return true;
    },
    async findOrAddUser(email) {
      const user = users.get(email) ?? { id: crypto.randomUUID(), email };
      users.set(email, user);
      return user;
    },

    async addSession(tokenHash, userId, expiresAt) {
      const user = [...users.values()].find((u) => u.id === userId)!;
      sessions.set(tokenHash, { user, expiresAt });
    },
    async sessionUser(tokenHash, now) {
      const session = sessions.get(tokenHash);
      return session && session.expiresAt > now ? session.user : undefined;
    },
    endSession: async (tokenHash) => void sessions.delete(tokenHash),

    async hit(key, windowStart) {
      const old = hits.get(key);
      const count = old?.windowStart === windowStart ? old.count + 1 : 1;
      hits.set(key, { windowStart, count });
      return count;
    },
  };
}
