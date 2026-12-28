import { z } from 'zod';
import { CATEGORIES, REPORT_REASONS, type ReportReason } from '../src/types';
import { REGIONS } from '../src/lib/regions';

/** Used by the form for quick feedback, and again by the server, which has the final say. */

const PHONE = /(?:\+\s?64|\b0)(?:[\s().-]*\d){7,10}/;
const EMAIL = /\S+@\S+\.\S+/;
const ACCOUNT = /\b\d{2}[\s-]\d{4}[\s-]\d{7}[\s-]\d{2,3}\b/;

function text(max: number, tooLong: string) {
  return z
    .string()
    .transform((s) => s.normalize('NFC').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim())
    .refine((s) => s.length <= max, tooLong)
    .refine(
      (s) => !PHONE.test(s) && !EMAIL.test(s) && !ACCOUNT.test(s),
      'Leave out phone numbers, email addresses and bank accounts. This page is public.',
    );
}
const required = (max: number, missing: string, tooLong: string) =>
  text(max, tooLong).refine((s) => s.length > 0, missing);

/** Mainland and Stewart Island, or the Chatham Islands. */
export function inNewZealand(lat: number, lng: number): boolean {
  const mainland = lat > -47.6 && lat < -34 && lng > 166 && lng < 179;
  const chathams = lat > -44.7 && lat < -43.4 && lng > -177.5 && lng < -175.5;
  return mainland || chathams;
}

export const stallInput = z.object({
  position: z
    .object({ lat: z.number(), lng: z.number() }, 'Put the pin where the stall is.')
    .refine((p) => inNewZealand(p.lat, p.lng), 'That spot is outside New Zealand.'),
  region: z.enum(REGIONS.map((r) => r.name) as [string, ...string[]], 'Choose a region.'),
  town: required(60, 'Add the nearest town or place.', 'Keep the town under 60 letters.'),
  name: required(60, 'Give the stall a name.', 'Keep the name under 60 letters.'),
  directions: text(300, 'Keep the directions under 300 letters.'),
  products: z
    .array(
      z.object({
        category: z.enum(CATEGORIES),
        name: required(40, 'Say what this is.', 'Keep each product under 40 letters.'),
        price: text(30, 'Keep each price under 30 letters.')
          .transform((s) => s || null)
          .nullable(),
      }),
    )
    .min(1, "Add at least one thing that's for sale.")
    .max(12, 'You can list up to 12 products.'),
  payments: z
    .array(z.enum(['cash', 'bank_transfer', 'eftpos']))
    .min(1, 'Choose at least one way to pay.')
    .transform((list) => [...new Set(list)]),
  isOwner: z.boolean(),
  signposted: z.literal(true, 'Only stalls you can see from the road can be added.'),
});

export type StallInput = z.output<typeof stallInput>;

export const checkInput = z.object({
  check: z.enum(['in_stock', 'sold_out', 'still_right']),
  /** How long ago the button was tapped. An age works even if the phone's clock is wrong. */
  secondsAgo: z.number().min(0),
});

export const reportInput = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]], 'Choose what is wrong.'),
  // Only the admin sees this, so contact details are allowed here.
  note: z.string().max(300, 'Keep the note under 300 letters.').transform((s) => s.trim()),
});

/** One message per top-level field, which is how the form shows them. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0] ?? 'form')] ??= issue.message;
  return errors;
}

export const emailInput = z
  .string()
  .max(254)
  .transform((s) => s.trim().toLowerCase())
  .pipe(z.email("That doesn't look like an email address."));

export const codeInput = z
  .string()
  .transform((s) => s.replace(/\s/g, ''))
  .refine((s) => /^\d{6}$/.test(s), 'The code is 6 numbers.');
