import { RelicId, RelicRarity } from "./types";

export interface RelicDef {
  id: RelicId;
  name: string;
  rarity: RelicRarity;
  cost: number;
  blurb: string;
  glyph: string;
}

export const RELICS: RelicDef[] = [
  { id: "R01", name: "Streak Counter", rarity: "common", cost: 4, glyph: "🔥", blurb: "+1 Mult for each Combo step above 1." },
  { id: "R02", name: "Opening Act", rarity: "common", cost: 4, glyph: "🎬", blurb: "If this Clear is Combo 1, +20 Chips." },
  { id: "R03", name: "Spade Bias", rarity: "common", cost: 4, glyph: "♠", blurb: "Cleared Spades give +8 Chips." },
  { id: "R04", name: "Heart Bias", rarity: "common", cost: 4, glyph: "♥", blurb: "Cleared Hearts give +8 Chips." },
  { id: "R05", name: "Gap Filler", rarity: "common", cost: 4, glyph: "🪙", blurb: "+$2 whenever a column opens." },
  { id: "R06", name: "Court Cards", rarity: "common", cost: 4, glyph: "👑", blurb: "Cleared Jacks, Queens, and Kings give +6 Mult." },
  { id: "R07", name: "Pip Line", rarity: "common", cost: 4, glyph: "🂡", blurb: "Cleared 2–10 give +4 Chips." },
  { id: "R08", name: "Spare Change", rarity: "common", cost: 4, glyph: "🫙", blurb: "+$3 at Cash Out if Gold is below $12." },
  { id: "R09", name: "Chain Lightning", rarity: "uncommon", cost: 6, glyph: "⚡", blurb: "If Combo is 4 or more, ×1.5 Mult on that Clear." },
  { id: "R10", name: "Suit Choir", rarity: "uncommon", cost: 6, glyph: "🎶", blurb: "If three bottom cards share a suit, +6 Mult." },
  { id: "R11", name: "Open Table", rarity: "uncommon", cost: 6, glyph: "🪟", blurb: "+10 Chips per open column after this Clear." },
  { id: "R12", name: "Royal Support", rarity: "uncommon", cost: 6, glyph: "🛡", blurb: "If the supporting card is a face card, +7 Mult." },
  { id: "R13", name: "Ace Watch", rarity: "uncommon", cost: 6, glyph: "👁", blurb: "+15 Chips for each Ace on the bottom row." },
  { id: "R15", name: "Colorblind", rarity: "uncommon", cost: 6, glyph: "🎨", blurb: "Clears may use a higher card of the same color, not only the same suit." },
];

export const RELIC_BY_ID: Record<RelicId, RelicDef> = RELICS.reduce((acc, relic) => {
  acc[relic.id] = relic;
  return acc;
}, {} as Record<RelicId, RelicDef>);

export function relicSellValue(id: RelicId): number {
  return Math.max(1, Math.floor(RELIC_BY_ID[id].cost / 2));
}

export function relicsOfRarity(rarity: RelicRarity): RelicDef[] {
  return RELICS.filter(relic => relic.rarity === rarity);
}
