/**
 * QA session 1a (QA1-07): an error the room (or the game it runs) throws on purpose, whose message is a sentence for
 * the player ("The game is over", "You don't have a seat in this game."). The room's catch passes these on as they
 * are. Anything else that's thrown (a bug, the runtime's own "Cannot read properties of undefined") is logged, and the
 * player reads `UNEXPECTED_TEXT` instead: no internal message ever reaches a page.
 */
export class RoomRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoomRefusal";
  }
}

/** What a player reads when something went wrong that the room didn't mean (the voice guide: apologize once, say what's next). */
export const UNEXPECTED_TEXT = "Something went wrong on our side. Your orders are kept. Try again in a moment.";
