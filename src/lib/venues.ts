import type { Sport } from '../types';

export const VENUES_AS_OF = '2026-12-06';
export const VENUE_CITY = 'Medan, Indonesia';
export const CUSTOM_VENUE_VALUE = '__custom__';

export interface VenueOption {
  id: string;
  name: string;
  address: string;
  area: string;
}

/**
 * Curated list of Tennis Courts in Medan, Indonesia (verified as of 6 Dec 2026).
 */
export const MEDAN_TENNIS_VENUES: VenueOption[] = [
  {
    id: 'ten-bumi-asri',
    name: 'Bumi Asri Tennis Court',
    address: 'Komplek Bumi Asri, Cinta Damai, Medan Helvetia',
    area: 'Medan Helvetia',
  },
  {
    id: 'ten-cemara-fitness',
    name: 'Cemara Fitness Club Tennis Court',
    address: 'Komplek Cemara Asri, Percut Sei Tuan / Medan',
    area: 'Cemara Asri',
  },
  {
    id: 'ten-emerald-garden',
    name: 'Emerald Garden International Hotel Tennis Court',
    address: 'Jl. K.L. Yos Sudarso No. 1, Medan',
    area: 'Medan Barat',
  },
  {
    id: 'ten-gelanggang-remaja',
    name: 'Gelanggang Remaja Tennis Court',
    address: 'Jl. Sutomo Ujung, Medan',
    area: 'Medan Timur',
  },
  {
    id: 'ten-hotel-soechi',
    name: 'Hotel Soechi International Tennis Court',
    address: 'Jl. Cirebon No. 76A, Medan',
    area: 'Medan Kota',
  },
  {
    id: 'ten-kebun-bunga',
    name: 'Kebun Bunga Tennis Court',
    address: 'Jl. Candi Borobudur, Petisah Tengah, Medan Petisah',
    area: 'Medan Petisah',
  },
  {
    id: 'ten-kin-kemuning',
    name: 'Kin Urban Ground Tennis Kemuning',
    address: 'Jl. Kemuning No. 1, Perintis, Medan Timur',
    area: 'Medan Timur',
  },
  {
    id: 'ten-garuda',
    name: 'Lapangan Tenis Garuda',
    address: 'Jl. Garuda, Medan',
    area: 'Medan Sunggal',
  },
  {
    id: 'ten-makodam',
    name: 'Lapangan Tenis Makodam I/BB',
    address: 'Jl. Gatot Subroto KM 7.5, Medan',
    area: 'Medan Helvetia',
  },
  {
    id: 'ten-polda-sumut',
    name: 'Lapangan Tenis Polda Sumut',
    address: 'Jl. Candi Borobudur / Polda Sumut, Medan',
    area: 'Medan Petisah',
  },
  {
    id: 'ten-telkom-monginsidi',
    name: 'Lapangan Tenis Telkom Monginsidi',
    address: 'Jl. Monginsidi, Anggrung, Medan Polonia',
    area: 'Medan Polonia',
  },
  {
    id: 'ten-unimed',
    name: 'Lapangan Tenis Unimed',
    address: 'Kampus Unimed, Jl. Willem Iskandar, Medan Estate',
    area: 'Medan Estate',
  },
  {
    id: 'ten-usu',
    name: 'Lapangan Tenis USU',
    address: 'Jl. Tri Dharma No. 5, Padang Bulan, Medan Baru',
    area: 'Medan Baru',
  },
  {
    id: 'ten-mr-tennis',
    name: 'MR Tennis Club (Beringin Residence)',
    address: 'Jl. Beringin Raya No. 1, Medan',
    area: 'Medan Helvetia',
  },
  {
    id: 'ten-plush-premier',
    name: 'Plush Premier Tennis & Padel',
    address: 'Jl. Williem Iskandar No. 29A, Medan',
    area: 'Pancing / Medan Estate',
  },
  {
    id: 'ten-sempurna',
    name: 'Sempurna Tennis Center',
    address: 'Jl. Sempurna No. 192A, Medan',
    area: 'Medan Kota',
  },
  {
    id: 'ten-malibu',
    name: 'Taman Malibu Indah Tennis Court',
    address: 'Komplek Taman Malibu Indah, Polonia, Medan',
    area: 'Medan Polonia',
  },
  {
    id: 'ten-tasbi',
    name: 'TASBI Tennis Court',
    address: 'Komplek Taman Setia Budi Indah, Setia Budi, Medan',
    area: 'Setia Budi',
  },
  {
    id: 'ten-terminal-sport',
    name: 'Terminal Sport Center',
    address: 'Jl. SMTK Medan No. 10, Padang Bulan Selayang I, Medan Selayang',
    area: 'Medan Selayang',
  },
  {
    id: 'ten-trc',
    name: 'The Racket Club (TRC)',
    address: 'Jl. SMTK Medan Dalam, Padang Bulan Selayang I, Medan Selayang',
    area: 'Medan Selayang',
  },
  {
    id: 'ten-volta-karya',
    name: 'Volta Tennis Club — Indoor Karya',
    address: 'Jl. Karya Dalam No. 50, Helvetia Timur, Medan Helvetia',
    area: 'Medan Helvetia',
  },
  {
    id: 'ten-volta-kosek',
    name: 'Volta Tennis Club — Outdoor Kosek',
    address: 'Komplek CBD Polonia, Medan',
    area: 'Medan Polonia',
  },
];

/**
 * Curated list of Padel Courts in Medan, Indonesia (verified as of 6 Dec 2026).
 */
export const MEDAN_PADEL_VENUES: VenueOption[] = [
  {
    id: 'pad-black-cemara',
    name: 'Black Padel — Cemara',
    address: 'Jl. Cemara No. 51, Pulo Brayan Bengkel Baru, Medan Timur',
    area: 'Medan Timur',
  },
  {
    id: 'pad-black-sparman',
    name: 'Black Padel — S. Parman',
    address: 'Jl. S. Parman No. 269–283, Petisah Hulu, Medan Baru',
    area: 'Medan Baru',
  },
  {
    id: 'pad-court-society',
    name: 'Court Society',
    address: 'Jl. Pattimura No. 127, Medan',
    area: 'Medan Baru',
  },
  {
    id: 'pad-de-padel',
    name: 'De Padel Medan',
    address: 'Jl. Putri Hijau Dalam, Medan',
    area: 'Medan Barat',
  },
  {
    id: 'pad-deporte',
    name: 'Deporte Padel Club',
    address: 'Jl. Sei Asahan, Medan',
    area: 'Medan Selayang',
  },
  {
    id: 'pad-fiftynine-hub',
    name: 'Fiftynine Hub',
    address: 'Jl. Monginsidi No. 59, Polonia, Medan',
    area: 'Medan Polonia',
  },
  {
    id: 'pad-flowpadel',
    name: 'FlowPadel Medan',
    address: 'Jl. Sisingamangaraja No. 21, Medan Kota',
    area: 'Medan Kota',
  },
  {
    id: 'pad-forca',
    name: 'Força Padel Society',
    address: 'Jl. Willem Iskandar, Indra Kasih, Medan Tembung',
    area: 'Medan Tembung',
  },
  {
    id: 'pad-hala-ground',
    name: 'HALA Ground Academy',
    address: 'Jl. Dwikora No. 20–26, Tanjung Rejo, Medan Sunggal',
    area: 'Medan Sunggal',
  },
  {
    id: 'pad-kin-manhattan',
    name: 'Kin Urban Ground — Manhattan Flagship',
    address: 'Jl. Gatot Subroto KM 6.7 No. 100, Lalang, Medan Sunggal',
    area: 'Medan Sunggal',
  },
  {
    id: 'pad-kin-williem',
    name: 'Kin Urban Ground — Williem Iskandar',
    address: 'Jl. Williem Iskandar No. 229, Medan',
    area: 'Medan Estate',
  },
  {
    id: 'pad-legends',
    name: 'Legends Padel Courts',
    address: 'Jl. Gunung Krakatau No. 159–161, Medan',
    area: 'Medan Timur',
  },
  {
    id: 'pad-mpc',
    name: 'Medan Padel Club (MPC)',
    address: 'Jl. Jemadi No. 24, Pulo Brayan Darat II, Medan Timur',
    area: 'Medan Timur',
  },
  {
    id: 'pad-medan-padel-house',
    name: 'Medan Padel House',
    address: 'Jl. Dr. Mansyur Baru 1, Tanjung Rejo, Medan Sunggal',
    area: 'Medan Sunggal',
  },
  {
    id: 'pad-merak-jingga',
    name: 'Merak Jingga Padel',
    address: 'Jl. Merak Jingga, Kesawan, Medan Barat',
    area: 'Medan Pusat',
  },
  {
    id: 'pad-nexo',
    name: 'Nexo Padel Club Medan',
    address: 'Jl. Abdul Hakim No. 20, Padang Bulan, Medan Selayang',
    area: 'Medan Selayang',
  },
  {
    id: 'pad-noa',
    name: 'NOA Padel',
    address: 'Jl. Danau Toba No. 6, Medan',
    area: 'Medan Baru',
  },
  {
    id: 'pad-padel-culture',
    name: 'Padel Culture Medan',
    address: 'Kota Medan, Sumatera Utara',
    area: 'Medan',
  },
  {
    id: 'pad-padel-people',
    name: 'Padel People',
    address: 'Jl. H.M. Said No. 8, Gaharu, Medan Timur',
    area: 'Medan Timur',
  },
  {
    id: 'pad-padel-point',
    name: 'Padel Point Medan',
    address: 'Jl. Sultan Agung No. 1–3, Petisah Hulu, Medan Baru',
    area: 'Medan Baru',
  },
  {
    id: 'pad-citi-hotel',
    name: 'Padel Sport Citi International Hotel',
    address: 'Jl. Sun Yat Sen No. 77, Medan',
    area: 'Medan Kota',
  },
  {
    id: 'pad-plush-premier',
    name: 'Plush Premier Tennis & Padel',
    address: 'Jl. Williem Iskandar No. 29A, Medan',
    area: 'Pancing / Medan Estate',
  },
  {
    id: 'pad-q-padel',
    name: 'Q Padel House',
    address: 'Jl. Bunga Asoka No. 77i, Asam Kumbang, Medan Selayang',
    area: 'Medan Selayang',
  },
  {
    id: 'pad-ruang-padel',
    name: 'Ruang Padel',
    address: 'Jl. Sei Batang Hari No. 67, Babura Sunggal, Medan Sunggal',
    area: 'Medan Sunggal',
  },
  {
    id: 'pad-rustic',
    name: 'Rustic Padel',
    address: 'Jl. Amir Hamzah, Medan',
    area: 'Medan Barat',
  },
  {
    id: 'pad-the-peak',
    name: 'The Peak Padel Court',
    address: 'Kota Medan, Sumatera Utara',
    area: 'Medan',
  },
  {
    id: 'pad-ultimate',
    name: 'Ultimate Padel Medan',
    address: 'Jl. Adam Malik No. 90, Medan',
    area: 'Medan Barat',
  },
  {
    id: 'pad-uppercourt',
    name: 'UpperCourt Padel',
    address: 'Jl. Cemara No. 27A, Medan',
    area: 'Medan Timur',
  },
];

export function usesVenueDropdown(sport: Sport): boolean {
  return sport === 'tennis' || sport === 'padel';
}

export function getVenuesForSport(sport: Sport): VenueOption[] {
  if (sport === 'tennis') return MEDAN_TENNIS_VENUES;
  if (sport === 'padel') return MEDAN_PADEL_VENUES;
  return [];
}

export function findVenueByName(
  sport: Sport,
  name: string
): VenueOption | undefined {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return undefined;
  return getVenuesForSport(sport).find(
    (v) => v.name.toLowerCase() === normalized
  );
}
