import { END_REASON_LABELS, isChildPunktidPlayer, type GameSummary, type PunktidPlayer } from '@/lib/punktid/api';

// Estonian text for the Punktid screens, kept apart so it can be tested.

export const OF_NAME: Record<PunktidPlayer, string> = { kaspar: 'Kaspari', janne: 'Janne', henrik: 'Henriki', eneli: 'Eneli' };
export const WITH_NAME: Record<PunktidPlayer, string> = { kaspar: 'Kaspariga', janne: 'Jannega', henrik: 'Henrikiga', eneli: 'Eneliga' };

export function modeLabel(game: Pick<GameSummary, 'mode' | 'target'>) {
  return game.mode === 'target' && game.target ? `kuni ${game.target} punktini` : 'lõputu';
}

const timeFormat = new Intl.DateTimeFormat('et-EE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Tallinn' });
const dayFormat = new Intl.DateTimeFormat('et-EE', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Tallinn' });

export function whenLabel(iso: string | null) {
  return iso ? timeFormat.format(new Date(iso)) : '';
}

export function dayLabel(iso: string | null) {
  return iso ? dayFormat.format(new Date(iso)) : '';
}

// "Kaspar võitis 12 : 7 (kaks passi)", from the finished game's point of view.
export function resultLabel(game: GameSummary) {
  const score = `${game.scores[0]} : ${game.scores[1]}`;
  const how = game.endReason ? END_REASON_LABELS[game.endReason] : '';
  if (game.winnerSeat === null) return `Viik ${score}${how ? ` (${how})` : ''}`;
  // Won by the other's surrender while behind: the score is not the winner's.
  if (game.scores[game.winnerSeat] < game.scores[game.winnerSeat === 0 ? 1 : 0]) return `${game.names[game.winnerSeat]} võitis${how ? ` (${how})` : ''}, seis ${score}`;
  return `${game.names[game.winnerSeat]} võitis ${score}${how ? ` (${how})` : ''}`;
}

// Under the Punktid notifications switch, only when it is on and no phone of
// the player's could show a notification. The parents' phones are one group.
export function missingPhoneHint(player: PunktidPlayer) {
  return `${isChildPunktidPlayer(player) ? OF_NAME[player] : 'Vanema'} telefonis pole teavitusi veel sisse lülitatud. Vanem saab seda teha: Vanem → Seaded → See seade.`;
}
