import { and, desc, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export type StallRow = typeof schema.stalls.$inferSelect;
export type ReportRow = typeof schema.reports.$inferSelect;
export type StallChanges = Partial<Omit<StallRow, 'id' | 'createdBy' | 'createdAt'>>;
export interface User {
  id: string;
  email: string;
}
export interface CodeRow {
  codeHash: string;
  expiresAt: number;
  attempts: number;
}

export interface Store {
  listStalls(): Promise<StallRow[]>;
  getStall(id: string): Promise<StallRow | undefined>;
  addStall(row: StallRow): Promise<void>;
  changeStall(id: string, changes: StallChanges): Promise<void>;
  stallIdsAddedBy(userId: string): Promise<string[]>;
  photoBytesTotal(): Promise<number>;

  addReport(row: ReportRow): Promise<void>;
  /** For admins: open reports, newest first, with the stall each one is about. */
  openReports(): Promise<{ report: ReportRow; stall: StallRow }[]>;
  resolveReports(stallId: string, now: number): Promise<void>;
  /** For admins: any stall that hasn't been removed, hidden or not. */
  getStallForAdmin(id: string): Promise<StallRow | undefined>;
  newestStalls(): Promise<StallRow[]>;
  hiddenStalls(): Promise<StallRow[]>;

  saveCode(email: string, codeHash: string, expiresAt: number): Promise<void>;
  /** Counts the attempt first, so parallel guesses can't share one. */
  countCodeAttempt(email: string): Promise<CodeRow | undefined>;
  /** True only for the one request that uses the code up. */
  useCode(email: string, codeHash: string, now: number): Promise<boolean>;
  findOrAddUser(email: string, now: number): Promise<User>;

  addSession(tokenHash: string, userId: string, expiresAt: number): Promise<void>;
  sessionUser(tokenHash: string, now: number): Promise<User | undefined>;
  endSession(tokenHash: string): Promise<void>;

  /** Adds one to a counter and returns the new count for this time window. */
  hit(key: string, windowStart: number): Promise<number>;
}

const MAX_LISTED = 5000;
const ADMIN_LISTED = 100;

export function databaseStore(d1: D1Database): Store {
  const db = drizzle(d1, { schema });
  const { stalls, users, signInCodes, sessions, reports, rateLimits } = schema;
  const visible = isNull(stalls.hiddenAt);

  return {
    listStalls: () => db.select().from(stalls).where(visible).limit(MAX_LISTED),
    getStall: (id) => db.select().from(stalls).where(and(eq(stalls.id, id), visible)).get(),
    async addStall(row) {
      await db.insert(stalls).values(row);
    },
    async changeStall(id, changes) {
      await db.update(stalls).set(changes).where(eq(stalls.id, id));
    },
    async stallIdsAddedBy(userId) {
      const rows = await db.select({ id: stalls.id }).from(stalls).where(and(eq(stalls.createdBy, userId), visible));
      return rows.map((r) => r.id);
    },
    async photoBytesTotal() {
      const row = await db.select({ total: sql<number>`coalesce(sum(${stalls.photoBytes}), 0)` }).from(stalls).get();
      return row?.total ?? 0;
    },

    async addReport(row) {
      await db.insert(reports).values(row);
    },
    openReports: () =>
      db
        .select({ report: reports, stall: stalls })
        .from(reports)
        .innerJoin(stalls, eq(stalls.id, reports.stallId))
        .where(isNull(reports.resolvedAt))
        .orderBy(desc(reports.createdAt))
        .limit(500),
    async resolveReports(stallId, now) {
      await db.update(reports).set({ resolvedAt: now }).where(and(eq(reports.stallId, stallId), isNull(reports.resolvedAt)));
    },
    getStallForAdmin: (id) => db.select().from(stalls).where(and(eq(stalls.id, id), isNull(stalls.removedAt))).get(),
    newestStalls: () => db.select().from(stalls).where(visible).orderBy(desc(stalls.createdAt)).limit(ADMIN_LISTED),
    hiddenStalls: () =>
      db
        .select()
        .from(stalls)
        .where(and(isNotNull(stalls.hiddenAt), isNull(stalls.removedAt)))
        .orderBy(desc(stalls.hiddenAt))
        .limit(ADMIN_LISTED),

    async saveCode(email, codeHash, expiresAt) {
      const fresh = { codeHash, expiresAt, attempts: 0 };
      await db.insert(signInCodes).values({ email, ...fresh }).onConflictDoUpdate({ target: signInCodes.email, set: fresh });
    },
    countCodeAttempt: (email) =>
      db
        .update(signInCodes)
        .set({ attempts: sql`${signInCodes.attempts} + 1` })
        .where(eq(signInCodes.email, email))
        .returning()
        .get(),
    async useCode(email, codeHash, now) {
      const used = await db
        .update(signInCodes)
        .set({ expiresAt: 0 })
        .where(and(eq(signInCodes.email, email), eq(signInCodes.codeHash, codeHash), gt(signInCodes.expiresAt, now)))
        .returning({ email: signInCodes.email });
      return used.length === 1;
    },
    async findOrAddUser(email, now) {
      await db.insert(users).values({ id: crypto.randomUUID(), email, createdAt: now }).onConflictDoNothing();
      const user = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email)).get();
      return user!;
    },

    async addSession(tokenHash, userId, expiresAt) {
      await db.insert(sessions).values({ tokenHash, userId, expiresAt });
    },
    sessionUser: (tokenHash, now) =>
      db
        .select({ id: users.id, email: users.email })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
        .get(),
    async endSession(tokenHash) {
      await db.update(sessions).set({ expiresAt: 0 }).where(eq(sessions.tokenHash, tokenHash));
    },

    async hit(key, windowStart) {
      const row = await db
        .insert(rateLimits)
        .values({ key, windowStart, count: 1 })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            count: sql`case when ${rateLimits.windowStart} = ${windowStart} then ${rateLimits.count} + 1 else 1 end`,
            windowStart,
          },
        })
        .returning({ count: rateLimits.count })
        .get();
      return row.count;
    },
  };
}
