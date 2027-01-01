import { CardVal } from "../Deck";
import {
  applyVeilIfNeeded,
  canClickBlind,
  dealBlindBoard,
  drawForBlind,
  hideAndOpen,
  isPureClear,
  moveIntoOpen,
  promoteVisible,
  swapBottomCards,
} from "./board";
import { blindBaseGold, blindKindForIndex, nextBlindPosition, overscoreGold, pickBoss, rollBossMeta, targetScoreFor, unusedDraws } from "./blinds";
import { cloneBoard, createStandardRunDeck, promoteRank, shuffleRunDeck, visibleBottom } from "./cards";
import { CONSUMABLE_BY_ID } from "./consumables";
import { createRng, randomSeed, Rng } from "./rng";
import { canClearCard, canMoveCard, isDeadlocked, isDebuffedClear, legalClears } from "./rules";
import { earlyClearBonus, interestOn, pureClearBonus, scoreClear } from "./scoring";
import { buyOffer, buyOfferReplacing, generateShop, rerollShop, sellConsumable, sellRelic } from "./shop";
import {
  BlindState,
  CashOutLine,
  CONSUMABLE_SLOTS,
  ConsumableId,
  JuiceEvent,
  RELIC_SLOTS,
  RunState,
  STARTING_GOLD,
  UNDOS_PER_BLIND,
  UndoSnapshot,
} from "./types";

function cloneBlind(blind: BlindState): BlindState {
  return {
    ...blind,
    bossMeta: { ...blind.bossMeta },
    board: cloneBoard(blind.board),
    deck: blind.deck.map(card => ({ ...card })),
    openColumns: [...blind.openColumns],
    suitsCleared: [...blind.suitsCleared],
    peek: blind.peek ? blind.peek.map(card => ({ ...card })) : null,
    setAside: blind.setAside.map(card => ({ ...card })),
  };
}

function snapshot(state: RunState): UndoSnapshot {
  return {
    gold: state.gold,
    runScore: state.runScore,
    blind: cloneBlind(state.blind),
    relics: [...state.relics],
    consumables: [...state.consumables],
  };
}

function withRng(state: RunState, rng: Rng): RunState {
  return { ...state, rngState: rng.state() };
}

function rngOf(state: RunState): Rng {
  return createRng(state.seed, state.rngState);
}

function pushUndo(state: RunState): RunState {
  if (state.blind.undosLeft <= 0) return state;
  return { ...state, undoStack: [...state.undoStack, snapshot(state)] };
}

function restoreSetAside(state: RunState): RunState {
  if (state.blind.setAside.length === 0) return state;
  const restored = [...state.runDeck];
  for (const card of state.blind.setAside) {
    if (!restored.some(existing => existing.id === card.id)) {
      restored.push({ ...card });
    }
  }
  return { ...state, runDeck: restored, blind: { ...state.blind, setAside: [] } };
}

export function dealCurrentBlind(state: RunState, rng: Rng): RunState {
  const kind = blindKindForIndex(state.blindIndex);
  let bossesUsed = state.bossesUsed;
  let bossId = undefined as RunState["blind"]["bossId"];
  if (kind === "boss") {
    const picked = pickBoss(rng, bossesUsed, state.ante);
    bossId = picked.bossId;
    bossesUsed = picked.bossesUsed;
  }
  const bossMeta = rollBossMeta(bossId, rng);
  const shuffled = shuffleRunDeck(state.runDeck, rng);
  const openingRows = 4;
  const dealt = dealBlindBoard(shuffled, openingRows);
  let deck = dealt.deck;
  let setAside: BlindState["setAside"] = [];
  if (bossId === "drought" && deck.length > 20) {
    setAside = deck.slice(20);
    deck = deck.slice(0, 20);
  }
  let blind: BlindState = {
    ante: state.ante,
    kind,
    bossId,
    bossMeta,
    targetScore: targetScoreFor(state.ante, kind),
    score: 0,
    combo: 0,
    undosLeft: UNDOS_PER_BLIND,
    board: dealt.board,
    deck,
    openColumns: [],
    cleared: 0,
    goldEarned: 0,
    suitsCleared: [],
    peek: null,
    setAside,
    drawsTaken: 0,
    startingDraws: unusedDraws(deck.length),
  };
  blind = applyVeilIfNeeded(blind);
  return {
    ...state,
    bossesUsed,
    phase: "blind",
    blind,
    shop: undefined,
    cashOut: undefined,
    undoStack: [],
    targeting: null,
    pendingGap: null,
    moveMode: false,
    juice: bossId ? { kind: "boss", labels: [bossId] } : undefined,
    rngState: rng.state(),
  };
}

export function createRun(seed: number = randomSeed()): RunState {
  const rng = createRng(seed);
  const runDeck = createStandardRunDeck();
  const base: RunState = {
    seed,
    rngState: rng.state(),
    ante: 1,
    blindIndex: 0,
    gold: STARTING_GOLD,
    runDeck,
    relics: [],
    consumables: [],
    relicSlots: RELIC_SLOTS,
    consumableSlots: CONSUMABLE_SLOTS,
    bossesUsed: [],
    phase: "blind",
    blind: {
      ante: 1,
      kind: "small",
      bossMeta: {},
      targetScore: targetScoreFor(1, "small"),
      score: 0,
      combo: 0,
      undosLeft: UNDOS_PER_BLIND,
      board: [],
      deck: [],
      openColumns: [],
      cleared: 0,
      goldEarned: 0,
      suitsCleared: [],
      peek: null,
      setAside: [],
      drawsTaken: 0,
      startingDraws: 9,
    },
    undoStack: [],
    runScore: 0,
    pureClears: 0,
    bestBlindScore: 0,
    schemaVersion: 1,
    targeting: null,
    pendingGap: null,
    moveMode: false,
  };
  return dealCurrentBlind(base, rng);
}

function applyClearScore(state: RunState, row: number, column: number, ignoreSupport: boolean): RunState {
  const card = state.blind.board[row][column];
  if (!canClearCard(state.blind, row, column, state.relics, ignoreSupport)) return state;

  const debuffed = isDebuffedClear(state.blind, card, column);
  const comboAfter = debuffed ? state.blind.combo : state.blind.combo + 1;
  const afterHide = hideAndOpen(state.blind, row, column);
  const veiled = applyVeilIfNeeded({ ...afterHide, combo: comboAfter });
  const breakdown = scoreClear({
    blind: state.blind,
    card,
    column,
    relics: state.relics,
    openedColumns: veiled.openColumns.length,
    comboAfter: debuffed ? state.blind.combo + 1 : comboAfter,
  });

  const suitsCleared = state.blind.suitsCleared.indexOf(card.suite) === -1
    ? [...state.blind.suitsCleared, card.suite]
    : state.blind.suitsCleared;

  let next: RunState = {
    ...state,
    gold: state.gold + breakdown.gold,
    runScore: state.runScore + breakdown.score,
    blind: {
      ...veiled,
      score: state.blind.score + breakdown.score,
      combo: comboAfter,
      goldEarned: state.blind.goldEarned + breakdown.gold,
      suitsCleared,
    },
    bestBlindScore: Math.max(state.bestBlindScore ?? 0, state.blind.score + breakdown.score),
    juice: {
      kind: "clear",
      chips: breakdown.chips,
      mult: breakdown.mult,
      xmult: breakdown.xmult,
      score: breakdown.score,
      gold: breakdown.gold,
      labels: breakdown.labels,
      row,
      column,
      combo: comboAfter,
    },
    targeting: null,
    pendingGap: null,
  };

  return resolveIfNeeded(next);
}

function pureClearBonusFor(state: RunState): number {
  const mult = 1 + Math.max(0, state.blind.combo - 1);
  const xmult = state.relics.indexOf("R09") !== -1 && state.blind.combo >= 4 ? 1.5 : 1;
  return pureClearBonus(mult, xmult);
}

function cashOutLines(state: RunState, pureClear: boolean, failed: boolean): { lines: CashOutLine[]; goldGained: number; scoreGained: number } {
  if (failed) {
    return { lines: [{ label: "Blind missed", gold: 0 }], goldGained: 0, scoreGained: 0 };
  }
  const lines: CashOutLine[] = [];
  let goldGained = 0;
  let scoreGained = 0;
  const base = blindBaseGold(state.blind.kind);
  lines.push({ label: `${state.blind.kind === "boss" ? "Boss" : state.blind.kind === "big" ? "Big" : "Small"} Blind`, gold: base });
  goldGained += base;

  const draws = unusedDraws(state.blind.deck.length);
  if (draws > 0) {
    const unusedGold = Math.min(9, draws);
    lines.push({ label: `Unused draws ×${draws}`, gold: unusedGold });
    goldGained += unusedGold;
    const early = earlyClearBonus(state.blind.deck.length);
    if (early > 0) {
      lines.push({ label: "Early clear", gold: 0, score: early });
      scoreGained += early;
    }
    if (draws >= 4) {
      lines.push({ label: "Efficient cash out", gold: 1 });
      goldGained += 1;
    }
  }

  if (pureClear) {
    const bonus = pureClearBonusFor(state);
    lines.push({ label: "Pure Clear", gold: 4, score: bonus });
    goldGained += 4;
    scoreGained += bonus;
  }

  const overscore = overscoreGold(state.blind.score + scoreGained, state.blind.targetScore);
  if (overscore > 0) {
    lines.push({ label: state.blind.score + scoreGained >= state.blind.targetScore * 2 ? "Overscore 200%" : "Overscore 150%", gold: overscore });
    goldGained += overscore;
  }

  const goldAfterRewards = state.gold + goldGained;
  const interest = interestOn(goldAfterRewards);
  if (interest > 0) {
    lines.push({ label: "Interest", gold: interest });
    goldGained += interest;
  }

  if (state.relics.indexOf("R08") !== -1 && state.gold < 12) {
    lines.push({ label: "Spare Change", gold: 3 });
    goldGained += 3;
  }

  return { lines, goldGained, scoreGained };
}

export function beginCashOut(state: RunState, pureClear: boolean, failed: boolean): RunState {
  const restored = restoreSetAside(state);
  const tally = cashOutLines(restored, pureClear, failed);
  return {
    ...restored,
    phase: failed ? "lost" : "cashout",
    gold: restored.gold + tally.goldGained,
    runScore: restored.runScore + tally.scoreGained,
    pureClears: restored.pureClears + (pureClear && !failed ? 1 : 0),
    bestBlindScore: Math.max(restored.bestBlindScore ?? 0, restored.blind.score + tally.scoreGained),
    cashOut: {
      ...tally,
      pureClear,
      failed,
    },
    undoStack: [],
    targeting: null,
    juice: { kind: "cashout", gold: tally.goldGained, score: tally.scoreGained, labels: tally.lines.map(line => line.label) },
    blind: {
      ...restored.blind,
      score: restored.blind.score + tally.scoreGained,
    },
  };
}

function resolveIfNeeded(state: RunState): RunState {
  if (state.phase !== "blind") return state;
  if (isPureClear(state.blind)) {
    const projected = state.blind.score + pureClearBonusFor(state);
    return beginCashOut(state, true, projected < state.blind.targetScore);
  }
  if (!isDeadlocked(state)) return state;
  if (state.blind.score >= state.blind.targetScore) {
    return beginCashOut(state, false, false);
  }
  return beginCashOut(state, false, true);
}

export function clickCard(state: RunState, row: number, column: number): RunState {
  if (state.phase !== "blind") return state;
  if (state.targeting) return targetCard(state, row, column);
  if (!canClickBlind(state.blind, row, column)) return state;
  if (state.pendingGap !== null && state.pendingGap !== undefined) {
    return moveCard(state, row, column, state.pendingGap);
  }
  if (state.moveMode && canMoveCard(state, row, column)) {
    return moveCard(state, row, column);
  }
  if (canClearCard(state.blind, row, column, state.relics)) {
    return applyClearScore(pushUndo(state), row, column, false);
  }
  if (canMoveCard(state, row, column)) {
    return moveCard(state, row, column);
  }
  return state;
}

export function moveCard(state: RunState, row: number, column: number, destColumn?: number): RunState {
  if (state.phase !== "blind") return state;
  if (!canMoveCard(state, row, column)) return state;
  const moved = moveIntoOpen(state.blind, row, column, destColumn);
  if (!moved) return state;
  const veiled = applyVeilIfNeeded(moved);
  return resolveIfNeeded({
    ...pushUndo(state),
    blind: veiled,
    juice: { kind: "move", row, column },
    targeting: null,
    pendingGap: null,
    moveMode: veiled.openColumns.length > 0 ? state.moveMode : false,
  });
}

export function tapGap(state: RunState, column: number): RunState {
  if (state.phase !== "blind") return state;
  if (state.blind.openColumns.indexOf(column) === -1) return state;
  if (state.blind.bossId === "lock") return state;
  return { ...state, pendingGap: column, targeting: null };
}

export function setMoveMode(state: RunState, moveMode: boolean): RunState {
  if (state.phase !== "blind") return state;
  return { ...state, moveMode, pendingGap: null };
}

export function cancelPendingGap(state: RunState): RunState {
  return { ...state, pendingGap: null };
}

export function drawCards(state: RunState): RunState {
  if (state.phase !== "blind") return state;
  if (state.blind.deck.length === 0) return state;
  const drawn = drawForBlind(state.blind);
  return resolveIfNeeded({
    ...pushUndo(state),
    blind: drawn,
    juice: { kind: "draw" },
    targeting: null,
    pendingGap: null,
  });
}

export function undoMove(state: RunState): RunState {
  if (state.phase !== "blind") return state;
  if (state.blind.undosLeft <= 0 || state.undoStack.length === 0) return state;
  const previous = state.undoStack[state.undoStack.length - 1];
  return {
    ...state,
    gold: previous.gold,
    runScore: previous.runScore,
    relics: [...previous.relics],
    consumables: [...previous.consumables],
    blind: { ...cloneBlind(previous.blind), undosLeft: state.blind.undosLeft - 1 },
    undoStack: state.undoStack.slice(0, -1),
    juice: undefined,
    targeting: null,
    pendingGap: null,
    moveMode: false,
  };
}

export function cashOutBlind(state: RunState): RunState {
  if (state.phase !== "blind") return state;
  if (state.blind.score < state.blind.targetScore) return state;
  return beginCashOut(state, isPureClear(state.blind), false);
}

export function continueFromCashOut(state: RunState): RunState {
  if (state.phase === "lost") return state;
  if (state.phase !== "cashout" || !state.cashOut || state.cashOut.failed) return state;
  const nextPos = nextBlindPosition(state.ante, state.blindIndex);
  if (nextPos.won) {
    return { ...state, phase: "won", cashOut: state.cashOut };
  }
  const rng = rngOf(state);
  const shop = generateShop(rng, state.relics);
  return withRng({
    ...state,
    phase: "shop",
    shop,
    targeting: null,
  }, rng);
}

export function leaveShop(state: RunState): RunState {
  if (state.phase !== "shop") return state;
  const nextPos = nextBlindPosition(state.ante, state.blindIndex);
  const rng = rngOf(state);
  const advanced: RunState = {
    ...state,
    ante: nextPos.ante,
    blindIndex: nextPos.blindIndex,
    shop: undefined,
    cashOut: undefined,
  };
  return dealCurrentBlind(advanced, rng);
}

export function buyShopItem(state: RunState, kind: "relic" | "consumable", index: number): RunState {
  return buyOffer(state, kind, index);
}

export function buyShopItemReplacing(
  state: RunState,
  kind: "relic" | "consumable",
  index: number,
  replaceIndex: number
): RunState {
  return buyOfferReplacing(state, kind, index, replaceIndex);
}

export function sellShopRelic(state: RunState, index: number): RunState {
  return sellRelic(state, index);
}

export function sellShopConsumable(state: RunState, index: number): RunState {
  return sellConsumable(state, index);
}

export function rerollCurrentShop(state: RunState): RunState {
  const rng = rngOf(state);
  const next = rerollShop(state, rng);
  return withRng(next, rng);
}

export function beginConsumable(state: RunState, index: number): RunState {
  if (state.phase !== "blind") return state;
  const id = state.consumables[index];
  if (!id) return state;
  const def = CONSUMABLE_BY_ID[id];
  if (def.tapsNeeded === 0) {
    return applyConsumable(state, index, []);
  }
  return {
    ...state,
    targeting: { consumableIndex: index, picks: [] },
  };
}

export function cancelTargeting(state: RunState): RunState {
  return { ...state, targeting: null };
}

function consumeAt(state: RunState, index: number): ConsumableId[] {
  return state.consumables.filter((_, i) => i !== index);
}

function applyConsumable(state: RunState, index: number, picks: { row: number; column: number }[]): RunState {
  const id = state.consumables[index];
  if (!id) return state;
  const withUndo = pushUndo(state);

  if (id === "C04") {
    if (state.blind.deck.length === 0) return state;
    const peek = state.blind.deck.slice(0, state.blind.bossId === "twinDraw" ? 8 : 4).map(card => ({ ...card, faceDown: false }));
    return {
      ...withUndo,
      consumables: consumeAt(state, index),
      blind: { ...state.blind, peek },
      targeting: null,
      juice: { kind: "consumable", labels: ["Peek"] },
    };
  }

  if (id === "C03") {
    if (legalClears(state, true).length === 0) return state;
    let next: RunState = { ...withUndo, consumables: consumeAt(state, index), targeting: null };
    let guard = 0;
    while (guard < 52) {
      const hits = legalClears(next, true);
      if (hits.length === 0) break;
      const hit = hits[0];
      const scored = applyClearScore({ ...next, undoStack: next.undoStack }, hit.row, hit.column, false);
      if (scored === next || scored.phase !== "blind") {
        next = scored;
        break;
      }
      next = scored;
      guard += 1;
    }
    return { ...next, juice: next.juice ?? { kind: "consumable", labels: ["Nuke"] } };
  }

  if (id === "C01") {
    if (picks.length < 2) return state;
    const swapped = swapBottomCards(state.blind, picks[0], picks[1]);
    if (!swapped) return state;
    return resolveIfNeeded({
      ...withUndo,
      consumables: consumeAt(state, index),
      blind: applyVeilIfNeeded(swapped),
      targeting: null,
      juice: { kind: "consumable", labels: ["Swap"] },
    });
  }

  if (id === "C02") {
    const pick = picks[0];
    if (!pick) return state;
    const card = state.blind.board[pick.row]?.[pick.column];
    if (!card || card.val === CardVal.Ace) return state;
    if (!canClearCard(state.blind, pick.row, pick.column, state.relics, true)) return state;
    const scored = applyClearScore({ ...withUndo, consumables: consumeAt(state, index) }, pick.row, pick.column, true);
    return scored;
  }

  if (id === "C05") {
    const pick = picks[0];
    if (!pick) return state;
    const card = state.blind.board[pick.row]?.[pick.column];
    if (!card || card.hidden || card.faceDown) return state;
    const nextVal = promoteRank(card.val);
    if (!nextVal) return state;
    const promoted = promoteVisible(state.blind, pick.row, pick.column, nextVal);
    if (!promoted) return state;
    return resolveIfNeeded({
      ...withUndo,
      consumables: consumeAt(state, index),
      blind: applyVeilIfNeeded(promoted),
      targeting: null,
      juice: { kind: "consumable", labels: ["Promote"] },
    });
  }

  return state;
}

export function targetCard(state: RunState, row: number, column: number): RunState {
  if (!state.targeting) return state;
  const index = state.targeting.consumableIndex;
  const id = state.consumables[index];
  if (!id) return cancelTargeting(state);
  const def = CONSUMABLE_BY_ID[id];
  if (!isValidTarget(state, id, row, column)) return state;
  const picks = [...state.targeting.picks, { row, column }];
  if (picks.length < def.tapsNeeded) {
    return { ...state, targeting: { consumableIndex: index, picks } };
  }
  return applyConsumable(state, index, picks);
}

export function isValidTarget(state: RunState, id: ConsumableId, row: number, column: number): boolean {
  const card = state.blind.board[row]?.[column];
  if (!card || card.hidden) return false;
  if (id === "C01") {
    if (!canClickBlind(state.blind, row, column)) return false;
    const picks = state.targeting?.picks ?? [];
    if (picks.length === 1 && picks[0].column === column) return false;
    return true;
  }
  if (id === "C02") {
    return canClickBlind(state.blind, row, column) && card.val !== CardVal.Ace && canClearCard(state.blind, row, column, state.relics, true);
  }
  if (id === "C05") {
    return !card.faceDown && card.val !== CardVal.Ace;
  }
  return false;
}

export function previewClear(state: RunState, row: number, column: number) {
  if (!canClearCard(state.blind, row, column, state.relics)) return null;
  const comboAfter = state.blind.combo + 1;
  const afterHide = hideAndOpen(state.blind, row, column);
  return scoreClear({
    blind: state.blind,
    card: state.blind.board[row][column],
    column,
    relics: state.relics,
    openedColumns: afterHide.openColumns.length,
    comboAfter,
  });
}

export function abandonRun(state: RunState): RunState {
  return beginCashOut(state, false, true);
}

export function nextJuice(state: RunState): JuiceEvent | undefined {
  return state.juice;
}

export function bottomSlots(state: RunState) {
  const slots = [];
  for (let column = 0; column < 4; column++) {
    const found = visibleBottom(state.blind.board, column);
    if (found) slots.push({ ...found, column });
  }
  return slots;
}
