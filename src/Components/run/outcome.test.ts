import { createRun } from "../../Logic/run";
import { cashOutMood, defeatMood, outcomeCopy } from "./outcome";

const runWith = (score: number, target: number, extra: Partial<ReturnType<typeof createRun>> = {}) => {
  const run = createRun(3);
  return {
    ...run,
    ...extra,
    blind: { ...run.blind, score, targetScore: target, ...(extra.blind ?? {}) },
    cashOut: extra.cashOut ?? { lines: [], goldGained: 0, scoreGained: 0, pureClear: false, failed: false },
  };
};

describe("outcome copy", () => {
  it("celebrates a clutch cash out differently from an overscore", () => {
    expect(cashOutMood(runWith(620, 600))).toBe("clutch");
    expect(outcomeCopy("cashout", runWith(620, 600)).headline).toBe("Scraped By!");
    expect(cashOutMood(runWith(980, 600))).toBe("overscore");
    expect(outcomeCopy("cashout", runWith(980, 600)).headline).toBe("Crushed It!");
  });

  it("uses fanfare headlines for bosses and pure clears", () => {
    const bossRun = createRun(3);
    const boss = {
      ...bossRun,
      blind: { ...bossRun.blind, kind: "boss" as const, score: 1300, targetScore: 1200 },
      cashOut: { lines: [], goldGained: 0, scoreGained: 0, pureClear: false, failed: false },
    };
    expect(outcomeCopy("cashout", boss).headline).toBe("Boss Toppled!");
    const pure = runWith(1400, 1200, {
      cashOut: { lines: [], goldGained: 4, scoreGained: 150, pureClear: true, failed: false },
    });
    expect(outcomeCopy("cashout", pure).headline).toBe("Pure Magic!");
    expect(outcomeCopy("victory", runWith(2000, 1200)).headline).toBe("The Table Is Yours!");
  });

  it("softens defeat copy when the player nearly made the target", () => {
    expect(defeatMood(runWith(530, 600), false)).toBe("close");
    expect(outcomeCopy("defeat", runWith(530, 600)).headline).toBe("So Close It Hurts...");
    expect(outcomeCopy("defeat", runWith(200, 600)).headline).toBe("Out of Tricks");
    expect(outcomeCopy("defeat", runWith(400, 600)).headline).toBe("The Deck Got You");
    expect(outcomeCopy("abandon", runWith(100, 600), true).headline).toBe("You Left the Felt");
  });
});
