import { createRun } from "./engine";
import { CONSUMABLES } from "./consumables";
import { RELICS } from "./relics";
import { ConsumableId, RelicId, RunState, RunStats } from "./types";

export const RUN_SAVE_KEY = "impossible.run.current";
export const RUN_STATS_KEY = "impossible.run.stats";
export const MODE_KEY = "impossible.mode";
export const RUN_SAVE_VERSION = 1;

export const EMPTY_STATS: RunStats = {
  runsStarted: 0,
  runsWon: 0,
  runsLost: 0,
  bestAnte: 0,
  bestBlindScore: 0,
  bestRunScore: 0,
  pureClears: 0,
};

const RELIC_IDS = RELICS.map(relic => relic.id);
const CONSUMABLE_IDS = CONSUMABLES.map(item => item.id);
const PHASES = ["blind", "cashout", "shop", "won", "lost"];

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or private-mode failures should never crash a run.
  }
}

function isRelicId(value: unknown): value is RelicId {
  return typeof value === "string" && RELIC_IDS.indexOf(value as RelicId) !== -1;
}

function isConsumableId(value: unknown): value is ConsumableId {
  return typeof value === "string" && CONSUMABLE_IDS.indexOf(value as ConsumableId) !== -1;
}

export function isValidRun(value: unknown): value is RunState {
  if (!value || typeof value !== "object") return false;
  const run = value as RunState;
  if (run.schemaVersion !== undefined && run.schemaVersion !== RUN_SAVE_VERSION) return false;
  if (typeof run.seed !== "number" || typeof run.gold !== "number" || typeof run.ante !== "number") return false;
  if (PHASES.indexOf(run.phase) === -1) return false;
  if (!run.blind || !Array.isArray(run.blind.board) || !Array.isArray(run.blind.deck)) return false;
  if (!run.blind.board.every(row => Array.isArray(row) && row.every(card => card && typeof card.suite === "string" && typeof card.val === "string"))) {
    return false;
  }
  if (!Array.isArray(run.relics) || !run.relics.every(isRelicId)) return false;
  if (!Array.isArray(run.consumables) || !run.consumables.every(isConsumableId)) return false;
  if (!Array.isArray(run.runDeck)) return false;
  return true;
}

export function loadRun(): RunState | null {
  const saved = readJson<unknown>(RUN_SAVE_KEY);
  if (!isValidRun(saved)) return null;
  return {
    ...saved,
    bestBlindScore: saved.bestBlindScore ?? saved.blind.score ?? 0,
    schemaVersion: RUN_SAVE_VERSION,
  };
}

export function saveRun(state: RunState | null): void {
  if (!state || state.phase === "won" || state.phase === "lost") {
    try {
      localStorage.removeItem(RUN_SAVE_KEY);
    } catch {
      // ignore
    }
    return;
  }
  writeJson(RUN_SAVE_KEY, { ...state, schemaVersion: RUN_SAVE_VERSION });
}

export function loadStats(): RunStats {
  const saved = readJson<RunStats>(RUN_STATS_KEY);
  if (!saved || typeof saved !== "object") return { ...EMPTY_STATS };
  return { ...EMPTY_STATS, ...saved };
}

export function saveStats(stats: RunStats): void {
  writeJson(RUN_STATS_KEY, stats);
}

export function recordRunStart(stats: RunStats): RunStats {
  const next = { ...stats, runsStarted: stats.runsStarted + 1 };
  saveStats(next);
  return next;
}

export function recordRunEnd(stats: RunStats, state: RunState): RunStats {
  const next: RunStats = {
    ...stats,
    runsWon: stats.runsWon + (state.phase === "won" ? 1 : 0),
    runsLost: stats.runsLost + (state.phase === "lost" ? 1 : 0),
    bestAnte: Math.max(stats.bestAnte, state.ante),
    bestBlindScore: Math.max(stats.bestBlindScore, state.bestBlindScore ?? 0, state.blind.score),
    bestRunScore: Math.max(stats.bestRunScore, state.runScore),
    pureClears: stats.pureClears + state.pureClears,
  };
  saveStats(next);
  return next;
}

export function loadMode(): "classic" | "run" {
  try {
    return localStorage.getItem(MODE_KEY) === "run" ? "run" : "classic";
  } catch {
    return "classic";
  }
}

export function saveMode(mode: "classic" | "run"): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function freshRun(): RunState {
  return createRun();
}
