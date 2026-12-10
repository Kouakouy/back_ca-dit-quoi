import {
  abidjanDay,
  abidjanWeek,
  pointsFor,
  questionCount,
  xpFor,
} from '../src/game/rules';
import { playerLevel } from '../src/players/players';

describe('Règles officielles', () => {
  it('borne le bonus et annule les réponses hors délai', () => {
    expect(pointsFor(true, 0)).toBe(150);
    expect(pointsFor(true, 7_500)).toBe(125);
    expect(pointsFor(true, 14_999)).toBe(100);
    expect(pointsFor(true, 15_000)).toBe(0);
    expect(pointsFor(false, 0)).toBe(0);
    expect(questionCount * pointsFor(true, 0)).toBe(1500);
  });

  it('calcule l’XP et les niveaux indépendamment du bonus de rapidité', () => {
    expect(xpFor(0)).toBe(0);
    expect(xpFor(4)).toBe(40);
    expect(xpFor(10)).toBe(120);
    expect([999, 1000, 4999, 5000, 9999, 10000].map(playerLevel)).toEqual([
      'Débutant',
      'Connaisseur',
      'Connaisseur',
      'Expert',
      'Expert',
      'Légende ivoirienne',
    ]);
  });

  it('ouvre le jour et la semaine à minuit à Abidjan', () => {
    const sunday = new Date('2026-12-06T23:59:59.999Z');
    const monday = new Date('2026-12-07T00:00:00.000Z');

    expect(abidjanDay(sunday)).toBe('2026-12-06');
    expect(abidjanDay(monday)).toBe('2026-12-07');
    expect(abidjanWeek(sunday).end).toEqual(monday);
    expect(abidjanWeek(monday).start).toEqual(monday);
  });
});
