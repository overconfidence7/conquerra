/**
 * A long turn: an hour or more (games played across days). "Your turn" may come by email too, and a vote to end the game
 * on points stays open until the turn's clock runs out. Its own file: the server uses it, and the start-up bundle has no
 * need of it.
 */
export const LONG_TURN_S = 3600;
export const isLongTurn = (turnMs: number | null | undefined) => (turnMs ?? 0) >= LONG_TURN_S * 1000;
