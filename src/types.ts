export const CATEGORIES = ['fruit', 'vegetables', 'eggs', 'honey', 'firewood', 'plants', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  fruit: 'Fruit',
  vegetables: 'Veges',
  eggs: 'Eggs',
  honey: 'Honey',
  firewood: 'Firewood',
  plants: 'Plants',
  other: 'Other',
};

export type Payment = 'cash' | 'bank_transfer' | 'eftpos';
export const PAYMENT_LABELS: Record<Payment, string> = {
  cash: 'Cash in the box',
  bank_transfer: 'Bank transfer',
  eftpos: 'EFTPOS',
};

export interface Product {
  name: string;
  category: Category;
  /** Shown as written on the sign, for example "$6 a dozen". Null when there is no price. */
  price: string | null;
}

/** Deliberately has no owner name or phone number: those are never shown without consent. */
export interface Stall {
  id: string;
  name: string;
  town: string;
  region: string;
  lat: number;
  lng: number;
  directions: string;
  photoUrl: string | null;
  products: Product[];
  payments: Payment[];
  stock: 'in_stock' | 'sold_out';
  /** ISO time that someone last confirmed the stock. */
  checkedAt: string;
  confirmed: boolean;
  isExample: boolean;
}

export type StockCheck = 'in_stock' | 'sold_out' | 'still_right';

export const REPORT_REASONS = {
  gone: "It's not there any more",
  wrong_place: 'The pin is in the wrong place',
  unsafe: "It isn't safe to stop there",
  private: 'It shows private details or a person',
  owner_request: "It's my stall and I want it taken down",
  fake: "It's fake, rude or spam",
  other: 'Something else',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

/** What the admin page shows. Everyone else only ever gets a Stall. */
export interface AdminStall extends Stall {
  hidden: boolean;
  addedAt: string;
  reports: { id: string; reason: ReportReason; note: string; createdAt: string }[];
}

export interface Position {
  lat: number;
  lng: number;
}
