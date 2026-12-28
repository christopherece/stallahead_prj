import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { Payment, Product, ReportReason } from '../src/types';

/** People who have signed in. The email is only for signing in and is never shown. */
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  createdAt: integer('created_at').notNull(),
});

/** The latest sign-in code for each email, stored scrambled. */
export const signInCodes = sqliteTable('sign_in_codes', {
  email: text('email').primaryKey(),
  codeHash: text('code_hash').notNull(),
  expiresAt: integer('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
});

/** Signed-in devices. Only a scrambled copy of the cookie is kept. */
export const sessions = sqliteTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  expiresAt: integer('expires_at').notNull(),
});

export const stalls = sqliteTable(
  'stalls',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    town: text('town').notNull(),
    region: text('region').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    directions: text('directions').notNull(),
    products: text('products', { mode: 'json' }).$type<Product[]>().notNull(),
    payments: text('payments', { mode: 'json' }).$type<Payment[]>().notNull(),
    photoKey: text('photo_key'),
    photoBytes: integer('photo_bytes').notNull().default(0),
    stock: text('stock', { enum: ['in_stock', 'sold_out'] }).notNull(),
    checkedAt: integer('checked_at').notNull(),
    confirmed: integer('confirmed', { mode: 'boolean' }).notNull().default(false),
    /** Who added it. Private. */
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    /** Set when the person who added it says the stall is theirs. Private. */
    ownerId: text('owner_id').references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    /** Set when an admin hides the stall. Hidden stalls are never sent to the app. */
    hiddenAt: integer('hidden_at'),
    /** Set when an admin removes the stall. Its details and photo are wiped at the same time. */
    removedAt: integer('removed_at'),
  },
  (t) => [index('stalls_created_by').on(t.createdBy)],
);

/** Problems people have reported. Only admins see these. */
export const reports = sqliteTable(
  'reports',
  {
    id: text('id').primaryKey(),
    stallId: text('stall_id')
      .notNull()
      .references(() => stalls.id),
    reason: text('reason').$type<ReportReason>().notNull(),
    note: text('note').notNull(),
    createdAt: integer('created_at').notNull(),
    /** Set once an admin has dealt with it. */
    resolvedAt: integer('resolved_at'),
  },
  (t) => [index('reports_stall_id').on(t.stallId)],
);

/** Counts recent requests, so one person or program can't flood the app. */
export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  windowStart: integer('window_start').notNull(),
  count: integer('count').notNull(),
});
