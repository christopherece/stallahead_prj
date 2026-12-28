import type { Category, Payment, Product, Stall } from '../types';

/**
 * DEVELOPMENT ONLY. None of these stalls exist. Every name starts with "Example",
 * and each position is just the middle of a town or district, not a property.
 */
type Row = [
  what: string,
  town: string,
  region: string,
  lat: number,
  lng: number,
  products: [name: string, category: Category, price: string | null][],
  payments: Payment[],
  stock: Stall['stock'],
  hoursSinceCheck: number,
  confirmed?: boolean,
];

const ROWS: Row[] = [
  ['citrus stall', 'Kerikeri', 'Northland', -35.227, 173.948, [['Mandarins', 'fruit', '$4 a bag'], ['Lemons', 'fruit', '$2 a bag']], ['cash'], 'in_stock', 3],
  ['avocado stall', 'Whangārei', 'Northland', -35.725, 174.324, [['Avocados', 'fruit', '$5 for 4']], ['cash', 'bank_transfer'], 'sold_out', 20],
  ['vege stall', 'Pukekohe', 'Auckland', -37.201, 174.901, [['Potatoes', 'vegetables', '$6 for 5 kg'], ['Onions', 'vegetables', '$3 a bag']], ['cash', 'eftpos'], 'in_stock', 1],
  ['egg box', 'Matakana', 'Auckland', -36.35, 174.716, [['Free-range eggs', 'eggs', '$8 a dozen']], ['cash'], 'in_stock', 100],
  ['firewood stack', 'Cambridge', 'Waikato', -37.892, 175.47, [['Pine firewood', 'firewood', '$10 a bag'], ['Kindling', 'firewood', '$5 a bag']], ['bank_transfer'], 'in_stock', 30],
  ['honey box', 'Raglan', 'Waikato', -37.801, 174.871, [['Clover honey', 'honey', '$12 a jar']], ['cash'], 'in_stock', 8, false],
  ['kiwifruit stall', 'Te Puke', 'Bay of Plenty', -37.785, 176.329, [['Gold kiwifruit', 'fruit', '$5 a bag'], ['Feijoas', 'fruit', '$4 a bag']], ['cash', 'bank_transfer'], 'in_stock', 5],
  ['sweetcorn stall', 'Gisborne', 'Gisborne', -38.662, 178.018, [['Sweetcorn', 'vegetables', '$1 each']], ['cash'], 'sold_out', 80],
  ['stone fruit stall', 'Hastings', "Hawke's Bay", -39.64, 176.84, [['Peaches', 'fruit', '$6 a bag'], ['Plums', 'fruit', '$5 a bag']], ['cash', 'eftpos'], 'in_stock', 2],
  ['plant table', 'Ōpunake', 'Taranaki', -39.455, 173.858, [['Tomato seedlings', 'plants', '$3 each'], ['Succulents', 'plants', '$5 each']], ['cash'], 'in_stock', 26],
  ['vege box', 'Ōtaki', 'Wellington', -40.758, 175.15, [['Silverbeet', 'vegetables', '$3 a bunch'], ['Courgettes', 'vegetables', '$2 a bag']], ['cash', 'bank_transfer'], 'in_stock', 12],
  ['berry stall', 'Motueka', 'Tasman', -41.108, 173.011, [['Blueberries', 'fruit', '$7 a punnet'], ['Raspberry jam', 'other', '$8 a jar']], ['cash'], 'in_stock', 4],
  ['garlic stall', 'Blenheim', 'Marlborough', -41.514, 173.96, [['Garlic', 'vegetables', '$10 a plait']], ['cash'], 'in_stock', 140],
  ['egg and plant stall', 'Geraldine', 'Canterbury', -44.09, 171.243, [['Eggs', 'eggs', '$7 a dozen'], ['Lavender plants', 'plants', '$6 each']], ['cash', 'bank_transfer'], 'in_stock', 10],
  ['cherry stall', 'Cromwell', 'Otago', -45.038, 169.199, [['Cherries', 'fruit', '$15 a kg'], ['Apricots', 'fruit', '$8 a bag']], ['cash', 'eftpos'], 'in_stock', 6],
  ['firewood and swede stall', 'Gore', 'Southland', -46.099, 168.945, [['Mānuka firewood', 'firewood', '$15 a bag'], ['Swedes', 'vegetables', null]], ['cash'], 'in_stock', 48],
];

export function exampleStalls(now: number = Date.now()): Stall[] {
  return ROWS.map(([what, town, region, lat, lng, products, payments, stock, hours, confirmed = true], i) => ({
    id: `example-${i + 1}`,
    name: `Example ${what}`,
    town,
    region,
    lat,
    lng,
    directions: 'This is a made-up example. A real stall would say how to spot it and where to pull over.',
    photoUrl: null,
    products: products.map(([name, category, price]): Product => ({ name, category, price })),
    payments,
    stock,
    checkedAt: new Date(now - hours * 3_600_000).toISOString(),
    confirmed,
    isExample: true,
  }));
}
