import { createRun } from "./engine";
import { RunState, RunStats } from "./types";

export const RUN_SAVE_KEY = "impossible.run.current";
export const RUN_STATS_KEY = "impossible.run.stats";
export const MODE_KEY = "impossible.mode";

export const EMPTY_STATS: RunStats = {
  runsStarted: 0,
  runsWon: 0,
  runsLost: 0,
  bestAnte: 0,
  bestBlindScore: 0,
  bestRunScore: 0,
  pureClears: 0,
};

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

export function loadRun(): RunState | null {
  const saved = readJson<RunState>(RUN_SAVE_KEY);
  if (!saved || !saved.blind || !Array.isArray(saved.blind.board)) return null;
  return saved;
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
  writeJson(RUN_SAVE_KEY, state);
}

export function loadStats(): RunStats {
  return { ...EMPTY_STATS, ...(readJson<RunStats>(RUN_STATS_KEY) ?? {}) };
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
    bestBlindScore: Math.max(stats.bestBlindScore, state.blind.score),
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
