import { CardVal } from "../Deck";
import { canClickBlind } from "./board";
import { allBottomCards, cardColor, isFace, visibleBottom } from "./cards";
import { BlindState, RelicId, RunCard, RunState } from "./types";

export interface SupportHit {
  card: RunCard;
  column: number;
  row: number;
}

export function findAllSupports(
  blind: BlindState,
  card: RunCard,
  column: number,
  relics: RelicId[]
): SupportHit[] {
  const colorblind = relics.indexOf("R15") !== -1;
  const hits: SupportHit[] = [];
  for (let other = 0; other < 4; other++) {
    if (other === column) continue;
    const bottom = visibleBottom(blind.board, other);
    if (!bottom) continue;
    const higher = +bottom.card.val > +card.val;
    if (!higher) continue;
    if (bottom.card.suite === card.suite) {
      hits.push({ card: bottom.card, column: other, row: bottom.row });
      continue;
    }
    if (colorblind && cardColor(bottom.card.suite) === cardColor(card.suite)) {
      hits.push({ card: bottom.card, column: other, row: bottom.row });
    }
  }
  return hits;
}

export function findSupport(
  blind: BlindState,
  card: RunCard,
  column: number,
  relics: RelicId[]
): SupportHit | null {
  return findAllSupports(blind, card, column, relics)[0] ?? null;
}

export function hasFaceSupport(
  blind: BlindState,
  card: RunCard,
  column: number,
  relics: RelicId[]
): boolean {
  return findAllSupports(blind, card, column, relics).some(hit => isFace(hit.card.val));
}

export function aceCeilingDebuffs(blind: BlindState, card: RunCard): boolean {
  if (blind.bossId !== "aceCeiling") return false;
  return allBottomCards(blind.board).some(slot => slot.card.val === CardVal.Ace && slot.card.suite === card.suite);
}

export function isDebuffedClear(blind: BlindState, card: RunCard, column: number): boolean {
  if (blind.bossId === "pillar" && blind.bossMeta.lockedColumn === column) return true;
  if (blind.bossId === "monochrome" && blind.bossMeta.allowedColor && cardColor(card.suite) !== blind.bossMeta.allowedColor) {
    return true;
  }
  if (blind.bossId === "courtBan" && isFace(card.val)) return true;
  if (aceCeilingDebuffs(blind, card)) return true;
  return false;
}

export function canClearCard(
  blind: BlindState,
  row: number,
  column: number,
  relics: RelicId[],
  ignoreSupport: boolean = false
): boolean {
  if (!canClickBlind(blind, row, column)) return false;
  const card = blind.board[row][column];
  if (!card || card.hidden || card.faceDown) return false;
  if (card.val === CardVal.Ace) return false;
  if (ignoreSupport) return true;
  return findSupport(blind, card, column, relics) !== null;
}

export function canMoveCard(state: RunState, row: number, column: number): boolean {
  if (state.blind.bossId === "lock") return false;
  if (row === 0) return false;
  if (!canClickBlind(state.blind, row, column)) return false;
  return state.blind.openColumns.length > 0;
}

export function legalClears(state: RunState, scoringOnly: boolean = false): { row: number; column: number }[] {
  const hits: { row: number; column: number }[] = [];
  for (let column = 0; column < 4; column++) {
    const bottom = visibleBottom(state.blind.board, column);
    if (!bottom) continue;
    if (!canClearCard(state.blind, bottom.row, column, state.relics)) continue;
    if (scoringOnly && isDebuffedClear(state.blind, bottom.card, column)) continue;
    hits.push({ row: bottom.row, column });
  }
  return hits;
}

export function legalMoves(state: RunState): { row: number; column: number }[] {
  const hits: { row: number; column: number }[] = [];
  for (let column = 0; column < 4; column++) {
    const bottom = visibleBottom(state.blind.board, column);
    if (!bottom) continue;
    if (canMoveCard(state, bottom.row, column)) {
      hits.push({ row: bottom.row, column });
    }
  }
  return hits;
}

export function consumableCanHelp(state: RunState): boolean {
  const bottoms = allBottomCards(state.blind.board);
  for (const id of state.consumables) {
    if (id === "C02" && bottoms.some(slot => slot.card.val !== CardVal.Ace)) return true;
    if (id === "C03" && legalClears(state, true).length > 0) return true;
    if (id === "C01" && bottoms.length >= 2) return true;
    if (id === "C05" && bottoms.some(slot => slot.card.val !== CardVal.Ace && !slot.card.faceDown)) return true;
  }
  return false;
}

export function isDeadlocked(state: RunState): boolean {
  if (state.phase !== "blind") return false;
  if (legalClears(state).length > 0) return false;
  if (legalMoves(state).length > 0) return false;
  if (state.blind.deck.length > 0) return false;
  if (consumableCanHelp(state)) return false;
  return true;
}
