import { ConsumableId } from "./types";

export interface ConsumableDef {
  id: ConsumableId;
  name: string;
  cost: number;
  blurb: string;
  glyph: string;
  tapsNeeded: number;
  banner: string;
}

export const CONSUMABLES: ConsumableDef[] = [
  { id: "C01", name: "Swap", cost: 3, glyph: "⇄", tapsNeeded: 2, banner: "Tap two bottom cards to swap them.", blurb: "Swap two bottom-row cards in different columns." },
  { id: "C02", name: "Force-Clear", cost: 3, glyph: "💥", tapsNeeded: 1, banner: "Tap a bottom card to Force-Clear it.", blurb: "Clear one bottom non-Ace, ignoring suit support. Scores normally." },
  { id: "C03", name: "Nuke", cost: 3, glyph: "☢", tapsNeeded: 0, banner: "Nuke every legal bottom card.", blurb: "Clear every currently legal bottom card, left to right." },
  { id: "C04", name: "Peek", cost: 3, glyph: "👁", tapsNeeded: 0, banner: "Peek the next Draw.", blurb: "Reveal the next Draw, up to four cards." },
  { id: "C05", name: "Promote", cost: 3, glyph: "⬆", tapsNeeded: 1, banner: "Tap a visible card to raise its rank by 1.", blurb: "Increase one visible card's rank by 1. Aces cannot be Promoted." },
];

export const CONSUMABLE_BY_ID: Record<ConsumableId, ConsumableDef> = CONSUMABLES.reduce((acc, item) => {
  acc[item.id] = item;
  return acc;
}, {} as Record<ConsumableId, ConsumableDef>);

export function consumableSellValue(id: ConsumableId): number {
  return Math.max(1, Math.floor(CONSUMABLE_BY_ID[id].cost / 2));
}
