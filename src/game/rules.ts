import { Difficulty } from '../generated/prisma/client';

export const questionDurationMs = 15_000;
export const sessionDurationMs = 10 * 60_000;
export const questionPlan = [
  { difficulty: Difficulty.EASY, count: 3 },
  { difficulty: Difficulty.MEDIUM, count: 4 },
  { difficulty: Difficulty.HARD, count: 3 },
] as const;
export const questionCount = questionPlan.reduce(
  (sum, { count }) => sum + count,
  0,
);
export const dailyMode = 'defi-express';

export const badges = {
  FIRST_GAME: 'Première partie',
  PERFECT_GAME: 'Sans faute',
  CONNOISSEUR: 'Connaisseur',
} as const;

export function pointsFor(correct: boolean, responseMs: number) {
  if (!correct || responseMs >= questionDurationMs) return 0;
  return (
    100 +
    Math.floor(
      (50 * (questionDurationMs - Math.max(0, responseMs))) /
        questionDurationMs,
    )
  );
}

export function xpFor(correct: number) {
  return 10 * correct + (correct === questionCount ? 20 : 0);
}

const abidjanDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Abidjan',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function abidjanDay(now = new Date()) {
  const parts = abidjanDate.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)!.value;
  return [get('year'), get('month'), get('day')].join('-');
}

export function abidjanWeek(now = new Date()) {
  const start = new Date(`${abidjanDay(now)}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start, end };
}
