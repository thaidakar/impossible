import { CardVal, Suite } from "../Deck";
import { allBottomCards, isFace, isPip } from "./cards";
import { findSupport, isDebuffedClear } from "./rules";
import { BlindState, RANK_CHIPS, RelicId, RunCard, ScoreBreakdown } from "./types";

export interface ClearScoreInput {
  blind: BlindState;
  card: RunCard;
  column: number;
  relics: RelicId[];
  openedColumns: number;
  comboAfter: number;
}

export function columnOpenChips(openCountAfter: number, openedThisClear: boolean): number {
  if (!openedThisClear) return 0;
  if (openCountAfter >= 3) return 40;
  if (openCountAfter === 2) return 25;
  return 15;
}

export function comboMult(combo: number): number {
  return Math.max(0, combo - 1);
}

export function scoreClear(input: ClearScoreInput): ScoreBreakdown {
  const { blind, card, column, relics, openedColumns, comboAfter } = input;
  if (isDebuffedClear(blind, card, column)) {
    return {
      chips: 0,
      mult: 1,
      xmult: 1,
      score: 0,
      combo: Math.max(0, comboAfter - 1),
      labels: ["Debuffed · 0"],
      gold: 0,
    };
  }
  const labels: string[] = [];
  let chips = RANK_CHIPS[card.val];
  labels.push(`${chips} rank`);

  const openedThisClear = openedColumns > blind.openColumns.length;
  const boardChips = columnOpenChips(openedColumns, openedThisClear);
  if (boardChips > 0) {
    chips += boardChips;
    labels.push(`+${boardChips} column`);
  }

  if (relics.indexOf("R02") !== -1 && comboAfter === 1) {
    chips += 20;
    labels.push("Opening Act +20");
  }
  if (relics.indexOf("R03") !== -1 && card.suite === Suite.Spade) {
    chips += 8;
    labels.push("Spade Bias +8");
  }
  if (relics.indexOf("R04") !== -1 && card.suite === Suite.Heart) {
    chips += 8;
    labels.push("Heart Bias +8");
  }
  if (relics.indexOf("R07") !== -1 && isPip(card.val)) {
    chips += 4;
    labels.push("Pip Line +4");
  }
  if (relics.indexOf("R11") !== -1 && openedColumns > 0) {
    const bonus = 10 * openedColumns;
    chips += bonus;
    labels.push(`Open Table +${bonus}`);
  }
  if (relics.indexOf("R13") !== -1) {
    const aces = allBottomCards(blind.board).filter(slot => slot.card.val === CardVal.Ace).length;
    if (aces > 0) {
      const bonus = 15 * aces;
      chips += bonus;
      labels.push(`Ace Watch +${bonus}`);
    }
  }

  let mult = 1 + comboMult(comboAfter);
  if (relics.indexOf("R01") !== -1 && comboAfter > 1) {
    const bonus = comboAfter - 1;
    mult += bonus;
    labels.push(`Streak Counter +${bonus}`);
  }
  if (relics.indexOf("R06") !== -1 && isFace(card.val)) {
    mult += 6;
    labels.push("Court Cards +6");
  }
  if (relics.indexOf("R10") !== -1) {
    const counts: Record<string, number> = {};
    for (const slot of allBottomCards(blind.board)) {
      counts[slot.card.suite] = (counts[slot.card.suite] ?? 0) + 1;
    }
    if (Object.keys(counts).some(suite => counts[suite] >= 3)) {
      mult += 6;
      labels.push("Suit Choir +6");
    }
  }
  if (relics.indexOf("R12") !== -1) {
    const support = findSupport(blind, card, column, relics);
    if (support && isFace(support.card.val)) {
      mult += 7;
      labels.push("Royal Support +7");
    }
  }

  let xmult = 1;
  if (relics.indexOf("R09") !== -1 && comboAfter >= 4) {
    xmult *= 1.5;
    labels.push("Chain Lightning ×1.5");
  }

  const score = Math.floor(chips * mult * xmult);
  let gold = 0;
  if (relics.indexOf("R05") !== -1 && openedThisClear) {
    gold += 2;
    labels.push("Gap Filler +$2");
  }

  return { chips, mult, xmult, score, combo: comboAfter, labels, gold };
}

export function pureClearBonus(mult: number, xmult: number): number {
  return Math.floor(150 * mult * xmult);
}

export function earlyClearBonus(deckLength: number): number {
  return 25 * Math.floor(deckLength / 4);
}

export function interestOn(gold: number, cap: number = 5): number {
  return Math.min(cap, Math.floor(gold / 5));
}
