import { INTRO_STEPS, loadNudges, loadOnboarding, markIntroDone, markNudge, ONBOARDING_KEY } from "./onboarding";

describe("run onboarding persistence", () => {
  beforeEach(() => localStorage.clear());

  it("shows the intro until skip or finish is saved", () => {
    expect(loadOnboarding().introDone).toBe(false);
    expect(INTRO_STEPS).toHaveLength(3);
    markIntroDone();
    expect(loadOnboarding().introDone).toBe(true);
    expect(localStorage.getItem(ONBOARDING_KEY)).toContain("true");
  });

  it("remembers each contextual nudge after the first trigger", () => {
    expect(loadNudges().firstClear).toBe(false);
    markNudge("firstClear");
    markNudge("firstTarget");
    markNudge("firstShop");
    expect(loadNudges()).toEqual({ firstClear: true, firstTarget: true, firstShop: true });
  });
});
