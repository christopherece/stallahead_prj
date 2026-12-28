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

export interface Position {
  lat: number;
  lng: number;
}
