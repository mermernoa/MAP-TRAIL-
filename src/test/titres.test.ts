import { describe, expect, it } from 'vitest';
import { raceTitle } from '../lib/seoTitles';

const base = { name: 'Trail des Vikings', city: 'Bréhal', dateStart: '2027-03-14', dateEnd: '2027-03-14', courses: [{ distanceKm: 24 }, { distanceKm: 12 }] };

describe('titre des fiches course', () => {
  it('annonce la date et les distances quand la date est officielle', () => {
    expect(raceTitle({ ...base, dateStatus: 'official' })).toContain('Trail des Vikings 2027 : 14 mars, 12 et 24 km');
  });
  it("n'annonce jamais une date estimée", () => {
    const t = raceTitle({ ...base, dateStatus: 'estimated' });
    expect(t).toContain('Trail des Vikings 2027 à Bréhal : 12 et 24 km');
    expect(t).not.toContain('mars');
  });
  it('gère les week-ends', () => {
    expect(raceTitle({ ...base, dateEnd: '2027-03-15', dateStatus: 'official' })).toContain('14-15 mars');
  });
});
