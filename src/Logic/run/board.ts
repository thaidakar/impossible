import { CardVal, Suite } from "../Deck";
import { canClick, drawRow, GameState, hasWon } from "../Game";
import { cloneBoard, cloneCard, ensureBoardIds, revealBottomCards, veilBoard } from "./cards";
import { BlindState, RunCard } from "./types";

const HIDDEN_ACE: RunCard = { id: "hidden-ace", suite: Suite.Spade, val: CardVal.Ace, hidden: true };

export function asGameState(blind: BlindState): GameState {
  return {
    board: blind.board,
    deck: blind.deck,
    openColumns: blind.openColumns,
    cleared: blind.cleared,
    addUndoRow: false,
  };
}

export function canClickBlind(blind: BlindState, row: number, column: number): boolean {
  return canClick(asGameState(blind), row, column);
}

export function isPureClear(blind: BlindState): boolean {
  return hasWon(blind.board, blind.deck.length);
}

export function hideAndOpen(blind: BlindState, row: number, column: number): BlindState {
  const boardCopy = cloneBoard(blind.board);
  boardCopy[row][column] = { ...boardCopy[row][column], hidden: true, faceDown: false };
  const filtered = boardCopy.filter(r => !r.every(card => card.hidden));
  let openColumns = [...blind.openColumns];
  if (row === 0 && openColumns.indexOf(column) === -1) {
    openColumns = [...openColumns, column];
  }
  return {
    ...blind,
    board: filtered,
    openColumns,
    cleared: blind.cleared + 1,
  };
}

export function moveIntoOpen(blind: BlindState, row: number, column: number, destColumn?: number): BlindState | null {
  if (row === 0) return null;
  if (!canClickBlind(blind, row, column)) return null;
  if (blind.openColumns.length === 0) return null;
  const openColIdx = destColumn !== undefined && blind.openColumns.indexOf(destColumn) !== -1
    ? destColumn
    : blind.openColumns[0];
  const boardCopy = cloneBoard(blind.board);
  boardCopy[0][openColIdx] = cloneCard(blind.board[row][column]);
  boardCopy[row][column] = { ...boardCopy[row][column], hidden: true };
  const filtered = boardCopy.filter(r => !r.every(card => card.hidden));
  return {
    ...blind,
    board: filtered,
    openColumns: blind.openColumns.filter(i => i !== openColIdx),
  };
}

function drawOnce(blind: BlindState): BlindState {
  if (blind.deck.length === 0) return blind;
  const drawn = drawRow(asGameState(blind));
  return {
    ...blind,
    board: ensureBoardIds(drawn.state.board as RunCard[][]),
    deck: drawn.state.deck as RunCard[],
    openColumns: [],
  };
}

export function drawForBlind(blind: BlindState): BlindState {
  if (blind.deck.length === 0) return blind;
  let next = drawOnce(blind);
  if (blind.bossId === "twinDraw" && next.deck.length > 0) {
    next = drawOnce(next);
  }
  next = {
    ...next,
    combo: 0,
    peek: null,
    drawsTaken: blind.drawsTaken + 1,
  };
  if (blind.bossId === "veil") {
    next = { ...next, board: veilBoard(next.board) };
  } else {
    next = { ...next, board: revealBottomCards(next.board) };
  }
  return next;
}

export function dealBlindBoard(deck: RunCard[], rows: number): { board: RunCard[][]; deck: RunCard[] } {
  let state: GameState = {
    board: [],
    deck: deck.map(cloneCard),
    openColumns: [],
    cleared: 0,
    addUndoRow: false,
  };
  for (let i = 0; i < rows; i++) {
    state = drawRow(state).state;
  }
  return { board: ensureBoardIds(state.board as RunCard[][]), deck: state.deck as RunCard[] };
}

export function swapBottomCards(
  blind: BlindState,
  a: { row: number; column: number },
  b: { row: number; column: number }
): BlindState | null {
  if (a.column === b.column) return null;
  if (!canClickBlind(blind, a.row, a.column) || !canClickBlind(blind, b.row, b.column)) return null;
  const board = cloneBoard(blind.board);
  const cardA = board[a.row][a.column];
  const cardB = board[b.row][b.column];
  board[a.row][a.column] = cloneCard(cardB);
  board[b.row][b.column] = cloneCard(cardA);
  return { ...blind, board };
}

export function promoteVisible(blind: BlindState, row: number, column: number, nextVal: CardVal): BlindState | null {
  const card = blind.board[row]?.[column];
  if (!card || card.hidden || card.faceDown) return null;
  const board = cloneBoard(blind.board);
  board[row][column] = { ...card, val: nextVal };
  return { ...blind, board };
}

export function applyVeilIfNeeded(blind: BlindState): BlindState {
  if (blind.bossId !== "veil") {
    return { ...blind, board: revealBottomCards(blind.board) };
  }
  return { ...blind, board: veilBoard(blind.board) };
}

export { HIDDEN_ACE };
