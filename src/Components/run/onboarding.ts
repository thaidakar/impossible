export const ONBOARDING_KEY = "impossible.run.onboarding";
export const NUDGE_KEY = "impossible.run.nudges";

export interface OnboardingState {
  introDone: boolean;
}

export interface NudgeState {
  firstClear: boolean;
  firstTarget: boolean;
  firstShop: boolean;
}

const EMPTY_NUDGES: NudgeState = {
  firstClear: false,
  firstTarget: false,
  firstShop: false,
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
    // Persistence failures should not block play.
  }
}

export function loadOnboarding(): OnboardingState {
  const saved = readJson<OnboardingState>(ONBOARDING_KEY);
  return { introDone: !!saved?.introDone };
}

export function markIntroDone(): OnboardingState {
  const next = { introDone: true };
  writeJson(ONBOARDING_KEY, next);
  return next;
}

export function loadNudges(): NudgeState {
  return { ...EMPTY_NUDGES, ...(readJson<NudgeState>(NUDGE_KEY) ?? {}) };
}

export function markNudge(key: keyof NudgeState): NudgeState {
  const next = { ...loadNudges(), [key]: true };
  writeJson(NUDGE_KEY, next);
  return next;
}

export const INTRO_STEPS = [
  {
    title: "Beat the Target Score",
    body: "Clear cards just like Classic. Every clear earns Points: Card Value × Streak. Hit the Target before the deck runs out.",
  },
  {
    title: "Build Your Streak",
    body: "Consecutive clears without dealing boost your Multiplier: ×2, ×3, ×4. Dealing new cards resets your Streak, so chain clears first!",
  },
  {
    title: "Power Up in the Shop",
    body: "Earn Gold after each Blind. Buy Relics, which are rule-bending passives, and Consumables, which are one-use tactical powers.",
  },
];
