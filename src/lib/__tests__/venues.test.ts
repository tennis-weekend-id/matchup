import { describe, expect, it } from 'vitest';
import {
  MEDAN_PADEL_VENUES,
  MEDAN_TENNIS_VENUES,
  VENUES_AS_OF,
  findVenueByName,
  getVenuesForSport,
  usesVenueDropdown,
} from '../venues';

describe('Medan venue catalog', () => {
  it('uses dropdown for Tennis & Padel and free text for Table Tennis', () => {
    expect(usesVenueDropdown('tennis')).toBe(true);
    expect(usesVenueDropdown('padel')).toBe(true);
    expect(usesVenueDropdown('table_tennis')).toBe(false);
    expect(getVenuesForSport('table_tennis')).toEqual([]);
  });

  it('has curated, alphabetically sorted, unique Medan Tennis and Padel lists as of 6 Dec 2026', () => {
    expect(VENUES_AS_OF).toBe('2026-12-06');
    expect(MEDAN_TENNIS_VENUES.length).toBe(13);
    expect(MEDAN_PADEL_VENUES.length).toBe(28);

    for (const list of [MEDAN_TENNIS_VENUES, MEDAN_PADEL_VENUES]) {
      const ids = new Set<string>();
      const names = new Set<string>();
      for (const venue of list) {
        expect(venue.id.trim().length).toBeGreaterThan(0);
        expect(venue.name.trim().length).toBeGreaterThan(0);
        expect(venue.address.trim().length).toBeGreaterThan(0);
        expect(venue.area.trim().length).toBeGreaterThan(0);
        expect(ids.has(venue.id)).toBe(false);
        expect(names.has(venue.name.toLowerCase())).toBe(false);
        ids.add(venue.id);
        names.add(venue.name.toLowerCase());
      }

      const sortedNames = [...list]
        .map((v) => v.name)
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
      expect(list.map((v) => v.name)).toEqual(sortedNames);
    }
  });

  it('finds preset venues case-insensitively and returns undefined for custom venues', () => {
    const padelMatch = findVenueByName('padel', '  flowpadel medan  ');
    expect(padelMatch?.id).toBe('pad-flowpadel');

    const tennisMatch = findVenueByName('tennis', 'The Racket Club (TRC)');
    expect(tennisMatch?.id).toBe('ten-trc');

    const sonicsMatch = findVenueByName(
      'tennis',
      'Sonics Tennis Court (Plush Premier)'
    );
    expect(sonicsMatch?.id).toBe('ten-sonics');

    const quantumMatch = findVenueByName(
      'tennis',
      'Black Padel — Cemara (Quantum)'
    );
    expect(quantumMatch?.id).toBe('ten-black-padel-cemara');

    expect(findVenueByName('padel', 'Brand New Custom Court')).toBeUndefined();
    expect(findVenueByName('table_tennis', 'FlowPadel Medan')).toBeUndefined();
  });
});
