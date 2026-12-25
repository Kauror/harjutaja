// The numbers on the Punktid end-of-game screen (KO 19.12), all read off the
// final board and the game's start and end times; nothing extra is stored.

export type PunktidStats = {
  // Dots each side put on the board (captured ones included).
  dots: [number, number];
  totalDots: number;
  points: number;
  // Share of the board's points that hold a dot, 0–100.
  filledPercent: number;
  // Points inside captured areas (captured dots and the blocked empty points).
  enclosed: number;
  // Dots captured by both sides together.
  captured: number;
  durationMs: number | null;
};

export function gameStats(cells: string, scores: readonly [number, number], startedAt: string | number | null, finishedAt: string | number | null): PunktidStats {
  let a = 0;
  let b = 0;
  let enclosed = 0;
  for (const char of cells) {
    if (char === 'a' || char === 'A') a += 1;
    else if (char === 'b' || char === 'B') b += 1;
    if (char === 'A' || char === 'B' || char === '0' || char === '1') enclosed += 1;
  }
  const points = cells.length;
  const start = startedAt === null || startedAt === '' ? NaN : new Date(startedAt).getTime();
  const end = finishedAt === null || finishedAt === '' ? NaN : new Date(finishedAt).getTime();
  return {
    dots: [a, b],
    totalDots: a + b,
    points,
    filledPercent: points === 0 ? 0 : Math.round(((a + b) / points) * 1000) / 10,
    enclosed,
    captured: scores[0] + scores[1],
    durationMs: Number.isFinite(start) && Number.isFinite(end) && end >= start ? end - start : null
  };
}

// "45 s", "12 min", "1 h 5 min", "2 p 3 h".
export function durationLabel(ms: number | null) {
  if (ms === null) return '–';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return `${Math.max(1, Math.round(ms / 1000))} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} p ${hours % 24} h` : `${days} p`;
}

// The rows of the end screen, in order.
export function statsRows(names: readonly [string, string], stats: PunktidStats, moveCount: number): Array<[string, string]> {
  return [
    ['Püütud täppe kokku', String(stats.captured)],
    ['Mäng kestis', durationLabel(stats.durationMs)],
    ['Käike', String(moveCount)],
    [`${names[0]} pani täppe`, String(stats.dots[0])],
    [`${names[1]} pani täppe`, String(stats.dots[1])],
    ['Täppe kokku', String(stats.totalDots)],
    ['Laud täis', `${stats.filledPercent.toLocaleString('et-EE')} % (${stats.totalDots} / ${stats.points} punktist)`],
    ['Püütud aladel punkte', String(stats.enclosed)]
  ];
}
