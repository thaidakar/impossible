import { BlindKind, BossId, BossMeta, MAX_ANTE } from "./types";
import { Rng } from "./rng";

export interface BossDef {
  id: BossId;
  name: string;
  twist: string;
  harsh: boolean;
}

export const BOSSES: BossDef[] = [
  { id: "lock", name: "The Lock", twist: "Open-column moves are sealed. Plan every Clear.", harsh: false },
  { id: "twinDraw", name: "The Twin Draw", twist: "Each Draw deals two rows instead of one.", harsh: false },
  { id: "veil", name: "The Veil", twist: "Buried cards stay face-down until they reach the bottom.", harsh: false },
  { id: "drought", name: "The Drought", twist: "Only five Draws remain after the opening deal.", harsh: false },
  { id: "pillar", name: "The Pillar", twist: "Clears in one column score 0 and do not raise Combo.", harsh: true },
  { id: "monochrome", name: "The Monochrome", twist: "Off-color Clears score 0 and do not raise Combo.", harsh: true },
  { id: "aceCeiling", name: "The Ace Ceiling", twist: "While an Ace sits on the bottom, that suit's Clears score 0.", harsh: true },
  { id: "courtBan", name: "The Court Ban", twist: "Face-card Clears score 0 and do not raise Combo.", harsh: true },
];

export const BOSS_BY_ID: Record<BossId, BossDef> = BOSSES.reduce((acc, boss) => {
  acc[boss.id] = boss;
  return acc;
}, {} as Record<BossId, BossDef>);

export const ANTE1_BOSSES: BossId[] = BOSSES.filter(boss => !boss.harsh).map(boss => boss.id);

export function roundTo50(value: number): number {
  return Math.round(value / 50) * 50;
}

export function smallBlindScore(ante: number): number {
  return roundTo50(600 * Math.pow(1.6, ante - 1));
}

export function targetScoreFor(ante: number, kind: BlindKind): number {
  const small = smallBlindScore(ante);
  if (kind === "small") return small;
  if (kind === "big") return roundTo50(small * 1.5);
  return roundTo50(small * 2);
}

export function blindKindForIndex(blindIndex: number): BlindKind {
  if (blindIndex === 0) return "small";
  if (blindIndex === 1) return "big";
  return "boss";
}

export function blindBaseGold(kind: BlindKind): number {
  if (kind === "small") return 3;
  if (kind === "big") return 4;
  return 5;
}

export function blindLabel(ante: number, kind: BlindKind, bossId?: BossId): string {
  if (kind === "boss" && bossId) return BOSS_BY_ID[bossId].name;
  if (kind === "small") return `Ante ${ante} · Small Blind`;
  if (kind === "big") return `Ante ${ante} · Big Blind`;
  return `Ante ${ante} · Boss Blind`;
}

export function pickBoss(rng: Rng, used: BossId[], ante: number): { bossId: BossId; bossesUsed: BossId[] } {
  const catalog = ante <= 1 ? ANTE1_BOSSES : BOSSES.map(b => b.id);
  const remaining = catalog.filter(id => used.indexOf(id) === -1);
  const pool = remaining.length > 0 ? remaining : catalog;
  const bossId = rng.pick(pool);
  const bossesUsed = remaining.length > 0 ? [...used, bossId] : [bossId];
  return { bossId, bossesUsed };
}

export function rollBossMeta(bossId: BossId | undefined, rng: Rng): BossMeta {
  if (bossId === "pillar") {
    return { lockedColumn: rng.int(4) };
  }
  if (bossId === "monochrome") {
    return { allowedColor: rng.chance(1, 2) ? "red" : "black" };
  }
  return {};
}

export function nextBlindPosition(ante: number, blindIndex: number): { ante: number; blindIndex: number; won: boolean } {
  if (blindIndex < 2) {
    return { ante, blindIndex: blindIndex + 1, won: false };
  }
  if (ante >= MAX_ANTE) {
    return { ante, blindIndex, won: true };
  }
  return { ante: ante + 1, blindIndex: 0, won: false };
}

export function unusedDraws(deckLength: number): number {
  return Math.floor(deckLength / 4);
}

export function remainingDraws(deckLength: number, bossId?: BossId): number {
  if (bossId === "twinDraw") return Math.ceil(deckLength / 8);
  return unusedDraws(deckLength);
}

export function overscoreGold(score: number, target: number): number {
  if (score >= target * 2) return 4;
  if (score >= target * 1.5) return 2;
  return 0;
}
