import { RunState } from "../../Logic/run";

export type OutcomeKind = "cashout" | "victory" | "defeat" | "abandon";
export type OutcomeMood =
  | "clutch"
  | "clear"
  | "overscore"
  | "boss"
  | "pure"
  | "victory"
  | "close"
  | "defeat"
  | "abandon";

export interface OutcomeCopy {
  mood: OutcomeMood;
  kicker: string;
  headline: string;
  subtitle: string;
  emblem: string;
  confetti: number;
}

export function scoreRatio(score: number, target: number): number {
  if (target <= 0) return 0;
  return score / target;
}

export function cashOutMood(run: RunState): OutcomeMood {
  if (run.cashOut?.pureClear) return "pure";
  if (run.blind.kind === "boss") return "boss";
  const ratio = scoreRatio(run.blind.score, run.blind.targetScore);
  if (ratio >= 1.5) return "overscore";
  if (ratio < 1.15) return "clutch";
  return "clear";
}

export function defeatMood(run: RunState, abandoned: boolean): OutcomeMood {
  if (abandoned) return "abandon";
  const ratio = scoreRatio(run.blind.score, run.blind.targetScore);
  if (ratio >= 0.85) return "close";
  return "defeat";
}

export function outcomeCopy(kind: OutcomeKind, run: RunState, abandoned: boolean = false): OutcomeCopy {
  if (kind === "victory") {
    return {
      mood: "victory",
      kicker: "Ante 8 falls",
      headline: "The Table Is Yours!",
      subtitle: "Eight Antes, one stubborn deck, and you still walked out grinning.",
      emblem: "👑",
      confetti: 280,
    };
  }

  if (kind === "abandon" || (kind === "defeat" && abandoned)) {
    return {
      mood: "abandon",
      kicker: "Run folded",
      headline: "You Left the Felt",
      subtitle: "The cards will keep. Deal again whenever you want another go.",
      emblem: "🂠",
      confetti: 0,
    };
  }

  if (kind === "defeat") {
    const mood = defeatMood(run, false);
    if (mood === "close") {
      return {
        mood,
        kicker: `${run.blind.score} / ${run.blind.targetScore}`,
        headline: "So Close It Hurts...",
        subtitle: "The target was right there. One more clean streak might have done it.",
        emblem: "🥀",
        confetti: 0,
      };
    }
    const ratio = scoreRatio(run.blind.score, run.blind.targetScore);
    return {
      mood,
      kicker: `${run.blind.score} / ${run.blind.targetScore}`,
      headline: ratio < 0.5 ? "Out of Tricks" : "The Deck Got You",
      subtitle: "The columns went quiet. Shake it off and deal a fresh run.",
      emblem: "♠",
      confetti: 0,
    };
  }

  const mood = cashOutMood(run);
  if (mood === "pure") {
    return {
      mood,
      kicker: "Four Aces. Empty deck.",
      headline: "Pure Magic!",
      subtitle: "You didn't just beat the Blind. You made the table bow.",
      emblem: "✨",
      confetti: 280,
    };
  }
  if (mood === "boss") {
    return {
      mood,
      kicker: run.blind.bossId ? "Boss Blind cleared" : "Boss down",
      headline: "Boss Toppled!",
      subtitle: "The twist is broken. Scoop the gold and swagger into the Shop.",
      emblem: "🏆",
      confetti: 260,
    };
  }
  if (mood === "overscore") {
    return {
      mood,
      kicker: `${run.blind.score} smashed ${run.blind.targetScore}`,
      headline: "Crushed It!",
      subtitle: "That meter didn't just fill. It threw a party.",
      emblem: "🎉",
      confetti: 220,
    };
  }
  if (mood === "clutch") {
    return {
      mood,
      kicker: "Barely, beautifully",
      headline: "Scraped By!",
      subtitle: "Heart still pounding? Good. Take the gold and breathe.",
      emblem: "😅",
      confetti: 80,
    };
  }
  return {
    mood: "clear",
    kicker: "Target beaten",
    headline: "Blind Cleared!",
    subtitle: "Clean work. The Shop is open and the next Blind is waiting.",
    emblem: "🌟",
    confetti: 140,
  };
}
