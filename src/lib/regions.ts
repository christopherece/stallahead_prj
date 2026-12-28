export interface Region {
  name: string;
  lat: number;
  lng: number;
  zoom: number;
}

/** The 16 regions, north to south, with a view that frames each one on a phone. */
export const REGIONS: Region[] = [
  { name: 'Northland', lat: -35.45, lng: 173.9, zoom: 7 },
  { name: 'Auckland', lat: -36.85, lng: 174.75, zoom: 8 },
  { name: 'Waikato', lat: -37.9, lng: 175.45, zoom: 7 },
  { name: 'Bay of Plenty', lat: -38.05, lng: 176.7, zoom: 7.3 },
  { name: 'Gisborne', lat: -38.3, lng: 177.95, zoom: 7.5 },
  { name: "Hawke's Bay", lat: -39.5, lng: 176.8, zoom: 7.3 },
  { name: 'Taranaki', lat: -39.3, lng: 174.25, zoom: 8 },
  { name: 'Manawatū-Whanganui', lat: -39.7, lng: 175.5, zoom: 7 },
  { name: 'Wellington', lat: -41.1, lng: 175.35, zoom: 8 },
  { name: 'Tasman', lat: -41.35, lng: 172.7, zoom: 7.5 },
  { name: 'Nelson', lat: -41.25, lng: 173.3, zoom: 10 },
  { name: 'Marlborough', lat: -41.65, lng: 173.7, zoom: 7.7 },
  { name: 'West Coast', lat: -42.9, lng: 170.9, zoom: 6.5 },
  { name: 'Canterbury', lat: -43.6, lng: 171.7, zoom: 6.7 },
  { name: 'Otago', lat: -45.3, lng: 169.8, zoom: 7 },
  { name: 'Southland', lat: -45.9, lng: 167.9, zoom: 7 },
];
