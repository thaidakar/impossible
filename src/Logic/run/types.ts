import { Card, CardVal, Suite } from "../Deck";

export type BlindKind = "small" | "big" | "boss";
export type RunPhase = "blind" | "cashout" | "shop" | "won" | "lost";
export type RelicRarity = "common" | "uncommon" | "rare";
export type CardColor = "red" | "black";

export type BossId =
  | "lock"
  | "pillar"
  | "monochrome"
  | "twinDraw"
  | "veil"
  | "aceCeiling"
  | "drought"
  | "courtBan";

export type RelicId =
  | "R01" | "R02" | "R03" | "R04" | "R05" | "R06" | "R07" | "R08"
  | "R09" | "R10" | "R11" | "R12" | "R13" | "R15";

export type ConsumableId = "C01" | "C02" | "C03" | "C04" | "C05";

export interface RunCard extends Card {
  id: string;
  faceDown?: boolean;
}

export interface BossMeta {
  lockedColumn?: number;
  allowedColor?: CardColor;
}

export interface ScoreBreakdown {
  chips: number;
  mult: number;
  xmult: number;
  score: number;
  combo: number;
  labels: string[];
  gold: number;
}

export interface JuiceEvent {
  kind: "clear" | "move" | "draw" | "consumable" | "cashout" | "shop" | "boss";
  chips?: number;
  mult?: number;
  xmult?: number;
  score?: number;
  gold?: number;
  labels?: string[];
  row?: number;
  column?: number;
  combo?: number;
}

export interface BlindState {
  ante: number;
  kind: BlindKind;
  bossId?: BossId;
  bossMeta: BossMeta;
  targetScore: number;
  score: number;
  combo: number;
  undosLeft: number;
  board: RunCard[][];
  deck: RunCard[];
  openColumns: number[];
  cleared: number;
  goldEarned: number;
  suitsCleared: Suite[];
  peek: RunCard[] | null;
  setAside: RunCard[];
  drawsTaken: number;
  startingDraws: number;
}

export interface ShopOffer {
  kind: "relic" | "consumable";
  defId: string;
  price: number;
  sold: boolean;
}

export interface ShopState {
  relics: ShopOffer[];
  consumables: ShopOffer[];
  rerolls: number;
}

export interface CashOutLine {
  label: string;
  gold: number;
  score?: number;
}

export interface CashOutState {
  lines: CashOutLine[];
  goldGained: number;
  scoreGained: number;
  pureClear: boolean;
  failed: boolean;
}

export interface UndoSnapshot {
  gold: number;
  runScore: number;
  blind: BlindState;
  relics: RelicId[];
  consumables: ConsumableId[];
}

export interface RunStats {
  runsStarted: number;
  runsWon: number;
  runsLost: number;
  bestAnte: number;
  bestBlindScore: number;
  bestRunScore: number;
  pureClears: number;
}

export interface RunState {
  seed: number;
  rngState: number;
  ante: number;
  blindIndex: number;
  gold: number;
  runDeck: RunCard[];
  relics: RelicId[];
  consumables: ConsumableId[];
  relicSlots: number;
  consumableSlots: number;
  bossesUsed: BossId[];
  phase: RunPhase;
  blind: BlindState;
  shop?: ShopState;
  cashOut?: CashOutState;
  undoStack: UndoSnapshot[];
  juice?: JuiceEvent;
  runScore: number;
  pureClears: number;
  bestBlindScore: number;
  schemaVersion?: number;
  targeting?: {
    consumableIndex: number;
    picks: { row: number; column: number }[];
  } | null;
  pendingGap?: number | null;
  moveMode?: boolean;
}

export const RANK_CHIPS: Record<CardVal, number> = {
  [CardVal.Two]: 2,
  [CardVal.Three]: 3,
  [CardVal.Four]: 4,
  [CardVal.Five]: 5,
  [CardVal.Six]: 6,
  [CardVal.Seven]: 7,
  [CardVal.Eight]: 8,
  [CardVal.Nine]: 9,
  [CardVal.Ten]: 10,
  [CardVal.Jack]: 10,
  [CardVal.Queen]: 10,
  [CardVal.King]: 10,
  [CardVal.Ace]: 11,
};

export const RANK_ORDER: CardVal[] = [
  CardVal.Two, CardVal.Three, CardVal.Four, CardVal.Five, CardVal.Six,
  CardVal.Seven, CardVal.Eight, CardVal.Nine, CardVal.Ten, CardVal.Jack,
  CardVal.Queen, CardVal.King, CardVal.Ace,
];

export const STARTING_GOLD = 6;
export const RELIC_SLOTS = 5;
export const CONSUMABLE_SLOTS = 2;
export const UNDOS_PER_BLIND = 3;
export const MAX_ANTE = 8;
