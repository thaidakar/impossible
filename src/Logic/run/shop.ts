import { CONSUMABLES, CONSUMABLE_BY_ID } from "./consumables";
import { RELICS, RELIC_BY_ID, relicsOfRarity } from "./relics";
import { Rng } from "./rng";
import { ConsumableId, RelicId, RelicRarity, RunState, ShopOffer, ShopState } from "./types";

export function rerollCost(rerolls: number): number {
  return 4 + rerolls;
}

function rollRarity(rng: Rng): RelicRarity {
  const roll = rng.next();
  if (roll < 0.7) return "common";
  if (roll < 0.95) return "uncommon";
  return "rare";
}

function pickRelic(rng: Rng, owned: RelicId[], taken: RelicId[]): RelicId | null {
  const available = RELICS.filter(relic => owned.indexOf(relic.id) === -1 && taken.indexOf(relic.id) === -1);
  if (available.length === 0) return null;
  const rarity = rollRarity(rng);
  const ofRarity = relicsOfRarity(rarity).filter(relic => available.some(item => item.id === relic.id));
  const pool = ofRarity.length > 0 ? ofRarity : available;
  return rng.pick(pool).id;
}

function pickConsumable(rng: Rng): ConsumableId {
  return rng.pick(CONSUMABLES).id;
}

export function generateShop(rng: Rng, ownedRelics: RelicId[]): ShopState {
  const taken: RelicId[] = [];
  const relics: ShopOffer[] = [];
  for (let i = 0; i < 2; i++) {
    const id = pickRelic(rng, ownedRelics, taken);
    if (!id) break;
    taken.push(id);
    relics.push({ kind: "relic", defId: id, price: RELIC_BY_ID[id].cost, sold: false });
  }
  const consumables: ShopOffer[] = [0, 1].map(() => {
    const id = pickConsumable(rng);
    return { kind: "consumable" as const, defId: id, price: CONSUMABLE_BY_ID[id].cost, sold: false };
  });
  return { relics, consumables, rerolls: 0 };
}

export function buyOffer(state: RunState, kind: "relic" | "consumable", index: number): RunState {
  if (state.phase !== "shop" || !state.shop) return state;
  const offers = kind === "relic" ? state.shop.relics : state.shop.consumables;
  const offer = offers[index];
  if (!offer || offer.sold) return state;
  if (state.gold < offer.price) return state;
  if (kind === "relic") {
    if (state.relics.length >= state.relicSlots) return state;
    if (state.relics.indexOf(offer.defId as RelicId) !== -1) return state;
    const relics = [...state.shop.relics];
    relics[index] = { ...offer, sold: true };
    return {
      ...state,
      gold: state.gold - offer.price,
      relics: [...state.relics, offer.defId as RelicId],
      shop: { ...state.shop, relics },
      juice: { kind: "shop", gold: -offer.price, labels: [`Bought ${RELIC_BY_ID[offer.defId as RelicId].name}`] },
    };
  }
  if (state.consumables.length >= state.consumableSlots) return state;
  const consumables = [...state.shop.consumables];
  consumables[index] = { ...offer, sold: true };
  return {
    ...state,
    gold: state.gold - offer.price,
    consumables: [...state.consumables, offer.defId as ConsumableId],
    shop: { ...state.shop, consumables },
    juice: { kind: "shop", gold: -offer.price, labels: [`Bought ${CONSUMABLE_BY_ID[offer.defId as ConsumableId].name}`] },
  };
}

export function sellValueFor(state: RunState, kind: "relic" | "consumable", index: number): number {
  if (kind === "relic") {
    const id = state.relics[index];
    return id ? Math.max(1, Math.floor(RELIC_BY_ID[id].cost / 2)) : 0;
  }
  const id = state.consumables[index];
  return id ? Math.max(1, Math.floor(CONSUMABLE_BY_ID[id].cost / 2)) : 0;
}

export function canReplaceBuy(
  state: RunState,
  kind: "relic" | "consumable",
  index: number,
  replaceIndex: number
): boolean {
  if (state.phase !== "shop" || !state.shop) return false;
  const offers = kind === "relic" ? state.shop.relics : state.shop.consumables;
  const offer = offers[index];
  if (!offer || offer.sold) return false;
  if (kind === "relic") {
    if (!state.relics[replaceIndex]) return false;
    if (state.relics.indexOf(offer.defId as RelicId) !== -1 && state.relics[replaceIndex] !== offer.defId) return false;
  } else if (!state.consumables[replaceIndex]) {
    return false;
  }
  return state.gold + sellValueFor(state, kind, replaceIndex) >= offer.price;
}

export function buyOfferReplacing(
  state: RunState,
  kind: "relic" | "consumable",
  index: number,
  replaceIndex: number
): RunState {
  if (!canReplaceBuy(state, kind, index, replaceIndex)) return state;
  const sold = kind === "relic" ? sellRelic(state, replaceIndex) : sellConsumable(state, replaceIndex);
  if (sold === state) return state;
  const bought = buyOffer(sold, kind, index);
  return bought === sold ? state : bought;
}

export function sellRelic(state: RunState, index: number): RunState {
  if (state.phase !== "shop") return state;
  const id = state.relics[index];
  if (!id) return state;
  const value = Math.max(1, Math.floor(RELIC_BY_ID[id].cost / 2));
  return {
    ...state,
    gold: state.gold + value,
    relics: state.relics.filter((_, i) => i !== index),
    juice: { kind: "shop", gold: value, labels: [`Sold ${RELIC_BY_ID[id].name}`] },
  };
}

export function sellConsumable(state: RunState, index: number): RunState {
  if (state.phase !== "shop" && state.phase !== "blind") return state;
  const id = state.consumables[index];
  if (!id) return state;
  if (state.phase === "blind") return state;
  const value = Math.max(1, Math.floor(CONSUMABLE_BY_ID[id].cost / 2));
  return {
    ...state,
    gold: state.gold + value,
    consumables: state.consumables.filter((_, i) => i !== index),
    juice: { kind: "shop", gold: value, labels: [`Sold ${CONSUMABLE_BY_ID[id].name}`] },
  };
}

export function rerollShop(state: RunState, rng: Rng): RunState {
  if (state.phase !== "shop" || !state.shop) return state;
  const cost = rerollCost(state.shop.rerolls);
  if (state.gold < cost) return state;
  const shop = generateShop(rng, state.relics);
  return {
    ...state,
    gold: state.gold - cost,
    shop: { ...shop, rerolls: state.shop.rerolls + 1 },
    juice: { kind: "shop", gold: -cost, labels: ["Shop rerolled"] },
  };
}
