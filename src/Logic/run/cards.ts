import { CardVal, Suite, cardValues, suiteValues } from "../Deck";
import { CardColor, RANK_ORDER, RunCard } from "./types";
import { Rng } from "./rng";

let fallbackId = 0;

export function makeCardId(suite: Suite, val: CardVal, index: number): string {
  return `${suite}${val}-${index}`;
}

export function createStandardRunDeck(): RunCard[] {
  const deck: RunCard[] = [];
  let index = 0;
  for (const suite of suiteValues) {
    for (const val of cardValues) {
      deck.push({ id: makeCardId(suite, val, index), suite, val });
      index += 1;
    }
  }
  return deck;
}

export function cloneCard(card: RunCard): RunCard {
  return { ...card };
}

export function cloneBoard(board: RunCard[][]): RunCard[][] {
  return board.map(row => row.map(cloneCard));
}

export function isRed(suite: Suite): boolean {
  return suite === Suite.Heart || suite === Suite.Diamond;
}

export function cardColor(suite: Suite): CardColor {
  return isRed(suite) ? "red" : "black";
}

export function isFace(val: CardVal): boolean {
  return val === CardVal.Jack || val === CardVal.Queen || val === CardVal.King;
}

export function isPip(val: CardVal): boolean {
  return val !== CardVal.Jack && val !== CardVal.Queen && val !== CardVal.King && val !== CardVal.Ace;
}

export function promoteRank(val: CardVal): CardVal | null {
  const idx = RANK_ORDER.indexOf(val);
  if (idx < 0 || idx >= RANK_ORDER.length - 1) return null;
  return RANK_ORDER[idx + 1];
}

export function shuffleRunDeck(deck: RunCard[], rng: Rng): RunCard[] {
  return rng.shuffle(deck.map(cloneCard));
}

export function nextFallbackId(): string {
  fallbackId += 1;
  return `anon-${fallbackId}`;
}

export function visibleBottom(board: RunCard[][], column: number): { card: RunCard; row: number } | null {
  for (let row = board.length - 1; row >= 0; row--) {
    const card = board[row]?.[column];
    if (card && !card.hidden) {
      return { card, row };
    }
  }
  return null;
}

export function allBottomCards(board: RunCard[][]): { card: RunCard; row: number; column: number }[] {
  const result: { card: RunCard; row: number; column: number }[] = [];
  for (let column = 0; column < 4; column++) {
    const found = visibleBottom(board, column);
    if (found) result.push({ ...found, column });
  }
  return result;
}

export function revealBottomCards(board: RunCard[][]): RunCard[][] {
  const next = cloneBoard(board);
  for (let column = 0; column < 4; column++) {
    const found = visibleBottom(next, column);
    if (found && found.card.faceDown) {
      next[found.row][column] = { ...found.card, faceDown: false };
    }
  }
  return next;
}

export function veilBoard(board: RunCard[][]): RunCard[][] {
  const next = cloneBoard(board);
  for (let column = 0; column < 4; column++) {
    const bottom = visibleBottom(next, column);
    for (let row = 0; row < next.length; row++) {
      const card = next[row][column];
      if (!card || card.hidden) continue;
      const isBottom = bottom !== null && bottom.row === row;
      next[row][column] = { ...card, faceDown: !isBottom };
    }
  }
  return next;
}

export function ensureBoardIds(board: RunCard[][]): RunCard[][] {
  return board.map((row, ridx) =>
    row.map((card, cidx) => {
      if (card.id) return card;
      return { ...card, id: nextFallbackId() };
    })
  );
}
