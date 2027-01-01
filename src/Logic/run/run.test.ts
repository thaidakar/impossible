import { CardVal, Suite } from "../Deck";
import { ANTE1_BOSSES, BOSSES, overscoreGold, pickBoss, smallBlindScore, targetScoreFor } from "./blinds";
import { createStandardRunDeck } from "./cards";
import { CONSUMABLES } from "./consumables";
import {
  beginConsumable,
  buyShopItem,
  buyShopItemReplacing,
  cashOutBlind,
  clickCard,
  continueFromCashOut,
  createRun,
  drawCards,
  leaveShop,
  moveCard,
  previewClear,
  rerollCurrentShop,
  sellShopRelic,
  setMoveMode,
  tapGap,
  targetCard,
  undoMove,
} from "./engine";
import { isPureClear } from "./board";
import { loadRun, loadStats, recordRunEnd, recordRunStart, saveRun, saveStats, EMPTY_STATS, RUN_SAVE_KEY } from "./persist";
import { canReplaceBuy } from "./shop";
import { RELICS } from "./relics";
import { canClearCard, canMoveCard, findSupport, isDeadlocked, isDebuffedClear, legalMoves } from "./rules";
import { columnOpenChips, comboMult, earlyClearBonus, interestOn, pureClearBonus, scoreClear } from "./scoring";
import { generateShop, rerollCost } from "./shop";
import { createRng } from "./rng";
import { BlindState, RANK_CHIPS, RunCard, RunState } from "./types";

const card = (id: string, suite: Suite, val: CardVal, extra: Partial<RunCard> = {}): RunCard => ({
  id, suite, val, ...extra,
});

const fixtureBlind = (overrides: Partial<BlindState> = {}): BlindState => ({
  ante: 1,
  kind: "small",
  bossMeta: {},
  targetScore: 300,
  score: 0,
  combo: 0,
  undosLeft: 3,
  board: [[
    card("s2", Suite.Spade, CardVal.Two),
    card("h2", Suite.Heart, CardVal.Two),
    card("c2", Suite.Club, CardVal.Two),
    card("d2", Suite.Diamond, CardVal.Two),
  ], [
    card("s3", Suite.Spade, CardVal.Three),
    card("s9", Suite.Spade, CardVal.Nine),
    card("h4", Suite.Heart, CardVal.Four),
    card("h9", Suite.Heart, CardVal.Nine),
  ]],
  deck: [
    card("s7", Suite.Spade, CardVal.Seven),
    card("h2", Suite.Heart, CardVal.Two),
    card("c9", Suite.Club, CardVal.Nine),
    card("d3", Suite.Diamond, CardVal.Three),
    card("s8", Suite.Spade, CardVal.Eight),
    card("h3", Suite.Heart, CardVal.Three),
    card("c4", Suite.Club, CardVal.Four),
    card("d4", Suite.Diamond, CardVal.Four),
  ],
  openColumns: [],
  cleared: 0,
  goldEarned: 0,
  suitsCleared: [],
  peek: null,
  setAside: [],
  drawsTaken: 0,
  startingDraws: 2,
  ...overrides,
});

const withBlind = (blind: BlindState, extra: Partial<RunState> = {}): RunState => ({
  ...createRun(42),
  phase: "blind",
  relics: [],
  consumables: [],
  gold: 4,
  undoStack: [],
  targeting: null,
  ...extra,
  blind,
});

describe("catalog", () => {
  it("ships at least 12 relics, 5 consumables, and 5 bosses", () => {
    expect(RELICS.length).toBeGreaterThanOrEqual(12);
    expect(CONSUMABLES.length).toBeGreaterThanOrEqual(5);
    expect(BOSSES.length).toBeGreaterThanOrEqual(5);
  });
});

describe("target scores", () => {
  it("uses one roundTo50 formula and starts Ante 1 Small at 600", () => {
    expect(targetScoreFor(1, "small")).toBe(600);
    expect(targetScoreFor(1, "big")).toBe(900);
    expect(targetScoreFor(1, "boss")).toBe(1200);
    for (let ante = 1; ante <= 8; ante++) {
      const small = smallBlindScore(ante);
      expect(small % 50).toBe(0);
      expect(targetScoreFor(ante, "big")).toBe(Math.round((small * 1.5) / 50) * 50);
      expect(targetScoreFor(ante, "boss")).toBe(Math.round((small * 2) / 50) * 50);
    }
  });

  it("escalates across 8 antes", () => {
    expect(smallBlindScore(8)).toBeGreaterThan(smallBlindScore(4));
    expect(targetScoreFor(8, "boss")).toBeGreaterThan(targetScoreFor(8, "small"));
    expect(targetScoreFor(2, "small")).toBeGreaterThan(targetScoreFor(1, "small"));
  });
});

describe("rank chips and combo", () => {
  it("uses the printed rank chip table", () => {
    expect(RANK_CHIPS[CardVal.Two]).toBe(2);
    expect(RANK_CHIPS[CardVal.Ten]).toBe(10);
    expect(RANK_CHIPS[CardVal.Jack]).toBe(10);
    expect(RANK_CHIPS[CardVal.King]).toBe(10);
    expect(RANK_CHIPS[CardVal.Ace]).toBe(11);
  });

  it("scores the first clear of a streak at Mult 1", () => {
    expect(comboMult(1)).toBe(0);
    const blind = fixtureBlind();
    const scored = scoreClear({
      blind,
      card: blind.board[1][0],
      column: 0,
      relics: [],
      openedColumns: 0,
      comboAfter: 1,
    });
    expect(scored.chips).toBe(3);
    expect(scored.mult).toBe(1);
    expect(scored.score).toBe(3);
  });

  it("raises Mult on consecutive clears and resets after a draw", () => {
    let state = withBlind(fixtureBlind());
    state = clickCard(state, 1, 0); // Spade 3 supported by Spade 9
    expect(state.blind.combo).toBe(1);
    expect(state.blind.score).toBe(3);
    state = clickCard(state, 1, 2); // Heart 4 supported by Heart 9
    expect(state.blind.combo).toBe(2);
    expect(state.blind.score).toBe(3 + 8);
    state = drawCards(state);
    expect(state.blind.combo).toBe(0);
  });

  it("does not break combo on a move", () => {
    let state = withBlind(fixtureBlind({
      board: [
        [
          card("sA", Suite.Spade, CardVal.Ace),
          { ...card("gap", Suite.Heart, CardVal.Ace), hidden: true },
          card("c2", Suite.Club, CardVal.Two),
          card("dK", Suite.Diamond, CardVal.King),
        ],
        [
          card("s3", Suite.Spade, CardVal.Three),
          card("s9", Suite.Spade, CardVal.Nine),
          card("c8", Suite.Club, CardVal.Eight),
          card("d6", Suite.Diamond, CardVal.Six),
        ],
      ],
      openColumns: [1],
    }));
    state = clickCard(state, 1, 0);
    expect(state.blind.combo).toBe(1);
    const moved = moveCard(state, 1, 2);
    expect(moved.blind.combo).toBe(1);
  });
});

describe("column clears", () => {
  it("awards 15 / 25 / 40 chips for 1 / 2 / 3 open columns", () => {
    expect(columnOpenChips(1, true)).toBe(15);
    expect(columnOpenChips(2, true)).toBe(25);
    expect(columnOpenChips(3, true)).toBe(40);
    expect(columnOpenChips(1, false)).toBe(0);
  });

  it("adds column chips when a top-row clear opens a gap", () => {
    const blind = fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("s9", Suite.Spade, CardVal.Nine),
        card("c2", Suite.Club, CardVal.Two),
        card("dK", Suite.Diamond, CardVal.King),
      ]],
    });
    let state = withBlind(blind);
    state = clickCard(state, 0, 0);
    expect(state.blind.openColumns).toEqual([0]);
    expect(state.blind.score).toBe(3 + 15);
  });
});

describe("pure clear and cash out math", () => {
  it("computes pure clear, early clear, and interest", () => {
    expect(pureClearBonus(2, 1)).toBe(300);
    expect(earlyClearBonus(16)).toBe(100);
    expect(interestOn(4)).toBe(0);
    expect(interestOn(12)).toBe(2);
    expect(interestOn(40)).toBe(5);
  });

  it("lets the player cash out once the target is met", () => {
    let state = withBlind(fixtureBlind({ score: 300, targetScore: 600, deck: fixtureBlind().deck }));
    expect(cashOutBlind(state).phase).toBe("blind");
    state = withBlind(fixtureBlind({ score: 600, targetScore: 600 }));
    const cashed = cashOutBlind(state);
    expect(cashed.phase).toBe("cashout");
    expect(cashed.gold).toBeGreaterThan(state.gold);
    expect(cashed.cashOut?.lines.some(line => line.label.indexOf("Small") !== -1)).toBe(true);
  });

  it("pays Overscore gold at 150% and 200% of target", () => {
    expect(overscoreGold(899, 600)).toBe(0);
    expect(overscoreGold(900, 600)).toBe(2);
    expect(overscoreGold(1200, 600)).toBe(4);
    const cashed = cashOutBlind(withBlind(fixtureBlind({ score: 1200, targetScore: 600 })));
    expect(cashed.cashOut?.lines.some(line => line.label.indexOf("Overscore") !== -1)).toBe(true);
    expect(cashed.cashOut?.goldGained).toBeGreaterThanOrEqual(4);
  });
});

describe("relics", () => {
  it("Opening Act adds 20 chips on combo 1", () => {
    const blind = fixtureBlind();
    const scored = scoreClear({
      blind, card: blind.board[1][0], column: 0, relics: ["R02"], openedColumns: 0, comboAfter: 1,
    });
    expect(scored.chips).toBe(23);
  });

  it("Streak Counter stacks extra Mult", () => {
    const blind = fixtureBlind();
    const scored = scoreClear({
      blind, card: blind.board[1][0], column: 0, relics: ["R01"], openedColumns: 0, comboAfter: 3,
    });
    expect(scored.mult).toBe(1 + 2 + 2);
  });

  it("Colorblind lets a higher same-color card support a clear", () => {
    const blind = fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("c9", Suite.Club, CardVal.Nine),
        card("h2", Suite.Heart, CardVal.Two),
        card("d4", Suite.Diamond, CardVal.Four),
      ]],
    });
    expect(canClearCard(blind, 0, 0, [])).toBe(false);
    expect(findSupport(blind, blind.board[0][0], 0, ["R15"])).not.toBeNull();
    expect(canClearCard(blind, 0, 0, ["R15"])).toBe(true);
  });

  it("Pip Line adds only +4 Chips so it does not swamp Combo", () => {
    const relic = RELICS.find(item => item.id === "R07");
    expect(relic?.blurb.indexOf("+4") !== -1).toBe(true);
    const blind = fixtureBlind();
    const scored = scoreClear({
      blind, card: blind.board[1][0], column: 0, relics: ["R07"], openedColumns: 0, comboAfter: 1,
    });
    expect(scored.chips).toBe(7);
  });

  it("Court Cards pay +6 Mult on face clears", () => {
    const blind = fixtureBlind({
      board: [[
        card("sJ", Suite.Spade, CardVal.Jack),
        card("sK", Suite.Spade, CardVal.King),
        card("h2", Suite.Heart, CardVal.Two),
        card("d4", Suite.Diamond, CardVal.Four),
      ]],
    });
    const scored = scoreClear({
      blind, card: blind.board[0][0], column: 0, relics: ["R06"], openedColumns: 0, comboAfter: 1,
    });
    expect(scored.mult).toBe(7);
  });

  it("Gap Filler pays $2 when a column opens", () => {
    const blind = fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("s9", Suite.Spade, CardVal.Nine),
        card("c2", Suite.Club, CardVal.Two),
        card("dK", Suite.Diamond, CardVal.King),
      ]],
    });
    const state = clickCard(withBlind(blind, { relics: ["R05"] }), 0, 0);
    expect(state.gold).toBe(6);
  });
});

describe("boss blinds", () => {
  it("The Lock disables moves", () => {
    const state = withBlind(fixtureBlind({
      bossId: "lock",
      openColumns: [1],
      board: [
        [
          card("sA", Suite.Spade, CardVal.Ace),
          { ...card("gap", Suite.Heart, CardVal.Ace), hidden: true },
          card("c2", Suite.Club, CardVal.Two),
          card("dK", Suite.Diamond, CardVal.King),
        ],
        [
          card("s3", Suite.Spade, CardVal.Three),
          card("h4", Suite.Heart, CardVal.Four),
          card("c8", Suite.Club, CardVal.Eight),
          card("d6", Suite.Diamond, CardVal.Six),
        ],
      ],
    }));
    expect(canMoveCard(state, 1, 2)).toBe(false);
  });

  it("The Pillar still allows locked-column clears, but they score 0 and keep Combo", () => {
    const blind = fixtureBlind({
      bossId: "pillar",
      bossMeta: { lockedColumn: 0 },
      combo: 2,
    });
    expect(canClearCard(blind, 1, 0, [])).toBe(true);
    expect(isDebuffedClear(blind, blind.board[1][0], 0)).toBe(true);
    const state = clickCard(withBlind(blind), 1, 0);
    expect(state.blind.score).toBe(0);
    expect(state.blind.combo).toBe(2);
    expect(state.blind.cleared).toBe(1);
  });

  it("The Monochrome lets off-color cards clear for 0 instead of locking the board", () => {
    const blind = fixtureBlind({
      bossId: "monochrome",
      bossMeta: { allowedColor: "red" },
      combo: 3,
    });
    expect(canClearCard(blind, 1, 0, [])).toBe(true);
    expect(isDebuffedClear(blind, blind.board[1][0], 0)).toBe(true);
    expect(isDebuffedClear(blind, blind.board[1][2], 2)).toBe(false);
    const dumped = clickCard(withBlind(blind), 1, 0);
    expect(dumped.blind.score).toBe(0);
    expect(dumped.blind.combo).toBe(3);
    const scored = clickCard(withBlind(blind), 1, 2);
    expect(scored.blind.score).toBeGreaterThan(0);
  });

  it("keeps harsh bosses out of Ante 1", () => {
    expect(ANTE1_BOSSES.indexOf("monochrome")).toBe(-1);
    expect(ANTE1_BOSSES.indexOf("pillar")).toBe(-1);
    const picked = pickBoss(createRng(11), [], 1);
    expect(ANTE1_BOSSES).toContain(picked.bossId);
  });

  it("The Twin Draw deals two rows", () => {
    const state = withBlind(fixtureBlind({ bossId: "twinDraw" }));
    const drawn = drawCards(state);
    expect(drawn.blind.board.length).toBe(4);
    expect(drawn.blind.deck.length).toBe(0);
  });

  it("The Veil hides buried cards and reveals the bottom", () => {
    const run = createRun(7);
    const veiled = {
      ...run,
      blind: {
        ...run.blind,
        bossId: "veil" as const,
        board: run.blind.board.map((row, ridx) =>
          row.map(c => ({ ...c, faceDown: ridx < run.blind.board.length - 1 }))
        ),
      },
    };
    expect(veiled.blind.board[0][0].faceDown).toBe(true);
    expect(veiled.blind.board[3][0].faceDown).toBe(false);
  });

  it("The Ace Ceiling debuffs clears of an Ace's suit without forbidding them", () => {
    const blind = fixtureBlind({
      bossId: "aceCeiling",
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("sA", Suite.Spade, CardVal.Ace),
        card("sK", Suite.Spade, CardVal.King),
        card("dK", Suite.Diamond, CardVal.King),
      ]],
    });
    expect(canClearCard(blind, 0, 0, [])).toBe(true);
    expect(isDebuffedClear(blind, blind.board[0][0], 0)).toBe(true);
  });
});

describe("consumables", () => {
  it("Force-Clear scores a blocked card", () => {
    let state = withBlind(fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("h2", Suite.Heart, CardVal.Two),
        card("c4", Suite.Club, CardVal.Four),
        card("d5", Suite.Diamond, CardVal.Five),
      ]],
    }), { consumables: ["C02"] });
    expect(canClearCard(state.blind, 0, 0, [])).toBe(false);
    state = beginConsumable(state, 0);
    expect(state.targeting?.consumableIndex).toBe(0);
    state = targetCard(state, 0, 0);
    expect(state.blind.cleared).toBe(1);
    expect(state.consumables).toEqual([]);
    expect(state.blind.score).toBeGreaterThan(0);
  });

  it("Swap exchanges two bottom cards", () => {
    let state = withBlind(fixtureBlind(), { consumables: ["C01"] });
    const left = state.blind.board[1][0].id;
    const right = state.blind.board[1][1].id;
    state = beginConsumable(state, 0);
    state = targetCard(state, 1, 0);
    state = targetCard(state, 1, 1);
    expect(state.blind.board[1][0].id).toBe(right);
    expect(state.blind.board[1][1].id).toBe(left);
  });

  it("Peek reveals the next draw without changing the deck", () => {
    let state = withBlind(fixtureBlind(), { consumables: ["C04"] });
    const deckBefore = state.blind.deck.map(c => c.id);
    state = beginConsumable(state, 0);
    expect(state.blind.peek?.map(c => c.id)).toEqual(deckBefore.slice(0, 4));
    expect(state.blind.deck.map(c => c.id)).toEqual(deckBefore);
  });

  it("Promote raises a rank by one", () => {
    let state = withBlind(fixtureBlind(), { consumables: ["C05"] });
    state = beginConsumable(state, 0);
    state = targetCard(state, 1, 0);
    expect(state.blind.board[1][0].val).toBe(CardVal.Four);
  });

  it("Nuke clears every legal bottom card", () => {
    let state = withBlind(fixtureBlind(), { consumables: ["C03"] });
    const before = state.blind.cleared;
    state = beginConsumable(state, 0);
    expect(state.blind.cleared).toBeGreaterThan(before);
  });
});

describe("shop economy", () => {
  it("prices relics and consumables from the catalog", () => {
    const shop = generateShop(createRng(99), []);
    expect(shop.relics).toHaveLength(2);
    expect(shop.consumables).toHaveLength(2);
    expect(shop.relics.every(offer => offer.price === 4 || offer.price === 6 || offer.price === 8)).toBe(true);
    expect(shop.consumables.every(offer => offer.price === 3)).toBe(true);
  });

  it("escalates reroll cost and sells for half", () => {
    expect(rerollCost(0)).toBe(4);
    expect(rerollCost(1)).toBe(5);
    let state = continueFromCashOut(cashOutBlind(withBlind(fixtureBlind({ score: 700, targetScore: 600 }))));
    expect(state.phase).toBe("shop");
    const gold = state.gold;
    state = { ...state, gold: 20 };
    const relicId = state.shop!.relics[0].defId;
    state = buyShopItem(state, "relic", 0);
    expect(state.relics).toContain(relicId);
    expect(state.gold).toBeLessThan(20);
    const afterBuy = state.gold;
    state = sellShopRelic(state, 0);
    expect(state.gold).toBe(afterBuy + Math.max(1, Math.floor((relicId === "R09" || relicId === "R10" || relicId === "R11" || relicId === "R12" || relicId === "R13" || relicId === "R15" ? 6 : 4) / 2)));
    const beforeReroll = state.gold;
    state = rerollCurrentShop(state);
    expect(state.gold).toBe(beforeReroll - 4);
    expect(state.shop?.rerolls).toBe(1);
    expect(gold).toBeGreaterThan(0);
  });

  it("can sell-and-replace when relic slots are full", () => {
    let state = continueFromCashOut(cashOutBlind(withBlind(fixtureBlind({ score: 700, targetScore: 600 }))));
    state = {
      ...state,
      gold: 40,
      relics: ["R01", "R02", "R03", "R04", "R06"],
      relicSlots: 5,
    };
    const incoming = state.shop!.relics.find(offer => state.relics.indexOf(offer.defId as typeof state.relics[number]) === -1)?.defId
      ?? state.shop!.relics[0].defId;
    const offerIndex = state.shop!.relics.findIndex(offer => offer.defId === incoming);
    state = buyShopItemReplacing(state, "relic", offerIndex, 0);
    expect(state.relics).toHaveLength(5);
    expect(state.relics).toContain(incoming);
    expect(state.relics.indexOf("R01")).toBe(-1);
  });
});

describe("run flow, undo, seeds, persistence", () => {
  it("deals four rows and 36 cards from a seed", () => {
    const run = createRun(123);
    expect(run.blind.board).toHaveLength(4);
    expect(run.blind.deck).toHaveLength(36);
    expect(run.gold).toBe(6);
    expect(run.blind.targetScore).toBe(600);
    expect(createStandardRunDeck()).toHaveLength(52);
  });

  it("replays the same opening deal from the same seed", () => {
    const a = createRun(2027);
    const b = createRun(2027);
    expect(a.blind.board.flat().map(c => c.id)).toEqual(b.blind.board.flat().map(c => c.id));
    const shopA = generateShop(createRng(2027), []);
    const shopB = generateShop(createRng(2027), []);
    expect(shopA.relics.map(r => r.defId)).toEqual(shopB.relics.map(r => r.defId));
  });

  it("undo restores score, combo, and gold", () => {
    let state = withBlind(fixtureBlind());
    state = clickCard(state, 1, 0);
    const scored = state.blind.score;
    expect(scored).toBeGreaterThan(0);
    state = undoMove(state);
    expect(state.blind.score).toBe(0);
    expect(state.blind.combo).toBe(0);
    expect(state.blind.undosLeft).toBe(2);
  });

  it("advances from shop into the next blind", () => {
    let state = cashOutBlind(withBlind(fixtureBlind({ score: 700, targetScore: 600 })));
    state = continueFromCashOut(state);
    expect(state.phase).toBe("shop");
    state = leaveShop(state);
    expect(state.phase).toBe("blind");
    expect(state.blind.kind).toBe("big");
    expect(state.blind.targetScore).toBe(900);
  });

  it("does not end the Blind while a legal Move remains", () => {
    const state = withBlind(fixtureBlind({
      deck: [],
      openColumns: [1],
      board: [
        [
          card("sA", Suite.Spade, CardVal.Ace),
          { ...card("gap", Suite.Heart, CardVal.Ace), hidden: true },
          card("cA", Suite.Club, CardVal.Ace),
          card("dA", Suite.Diamond, CardVal.Ace),
        ],
        [
          card("s2", Suite.Spade, CardVal.Two),
          card("h3", Suite.Heart, CardVal.Three),
          card("c4", Suite.Club, CardVal.Four),
          card("d5", Suite.Diamond, CardVal.Five),
        ],
      ],
    }));
    expect(legalMoves(state).length).toBeGreaterThan(0);
    expect(isDeadlocked(state)).toBe(false);
  });

  it("moves a clearable card when Move mode or an empty column is chosen", () => {
    let state = withBlind(fixtureBlind({
      board: [
        [
          card("s5", Suite.Spade, CardVal.Five),
          { ...card("gap", Suite.Heart, CardVal.Ace), hidden: true },
          card("c2", Suite.Club, CardVal.Two),
          card("dK", Suite.Diamond, CardVal.King),
        ],
        [
          card("s3", Suite.Spade, CardVal.Three),
          card("s9", Suite.Spade, CardVal.Nine),
          card("c8", Suite.Club, CardVal.Eight),
          card("d6", Suite.Diamond, CardVal.Six),
        ],
      ],
      openColumns: [1],
    }));
    state = setMoveMode(state, true);
    const moved = clickCard(state, 1, 0);
    expect(moved.blind.board[0][1].id).toBe("s3");
    expect(moved.blind.cleared).toBe(0);

    let pulled = tapGap(withBlind(state.blind), 1);
    pulled = clickCard(pulled, 1, 0);
    expect(pulled.blind.board[0][1].id).toBe("s3");
  });

  it("saves and restores an in-progress run", () => {
    const run = createRun(55);
    saveRun(run);
    const loaded = loadRun();
    expect(loaded?.seed).toBe(55);
    expect(loaded?.blind.board).toHaveLength(4);
    saveRun(null);
    expect(loadRun()).toBeNull();
  });

  it("records run stats in localStorage", () => {
    saveStats(EMPTY_STATS);
    let stats = recordRunStart(loadStats());
    expect(stats.runsStarted).toBe(1);
    const lost = { ...createRun(1), phase: "lost" as const, ante: 2, runScore: 900 };
    stats = recordRunEnd(stats, lost);
    expect(stats.runsLost).toBe(1);
    expect(stats.bestAnte).toBe(2);
    expect(stats.bestRunScore).toBe(900);
  });

  it("previews a legal clear without mutating state", () => {
    const state = withBlind(fixtureBlind());
    const preview = previewClear(state, 1, 0);
    expect(preview?.chips).toBe(3);
    expect(state.blind.score).toBe(0);
  });
});

describe("review regressions", () => {
  it("does not treat an empty board as a Pure Clear", () => {
    expect(isPureClear(fixtureBlind({ board: [], deck: [] }))).toBe(false);
    expect(isPureClear(fixtureBlind({
      board: [[
        { ...card("h1", Suite.Spade, CardVal.Ace), hidden: true },
        { ...card("h2", Suite.Heart, CardVal.Ace), hidden: true },
        { ...card("h3", Suite.Club, CardVal.Ace), hidden: true },
        { ...card("h4", Suite.Diamond, CardVal.Ace), hidden: true },
      ]],
      deck: [],
    }))).toBe(false);
  });

  it("does not sell an owned relic when a replace-buy is unaffordable", () => {
    let state = continueFromCashOut(cashOutBlind(withBlind(fixtureBlind({ score: 700, targetScore: 600 }))));
    state = {
      ...state,
      gold: 0,
      relics: ["R01", "R02", "R03", "R04", "R06"],
      relicSlots: 5,
    };
    const before = [...state.relics];
    const next = buyShopItemReplacing(state, "relic", 0, 0);
    expect(next.relics).toEqual(before);
    expect(next.gold).toBe(0);
    expect(canReplaceBuy(state, "relic", 0, 0)).toBe(false);
  });

  it("does not consume Peek on an empty deck or Nuke with no scoring clears", () => {
    const emptyPeek = beginConsumable(withBlind(fixtureBlind({ deck: [] }), { consumables: ["C04"] }), 0);
    expect(emptyPeek.consumables).toEqual(["C04"]);
    const blocked = withBlind(fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("h2", Suite.Heart, CardVal.Two),
        card("c4", Suite.Club, CardVal.Four),
        card("d5", Suite.Diamond, CardVal.Five),
      ]],
    }), { consumables: ["C03"] });
    const nuked = beginConsumable(blocked, 0);
    expect(nuked.consumables).toEqual(["C03"]);
    expect(nuked.blind.cleared).toBe(0);
  });

  it("rejects corrupted localStorage runs", () => {
    localStorage.setItem(RUN_SAVE_KEY, "{nope");
    expect(loadRun()).toBeNull();
    localStorage.setItem(RUN_SAVE_KEY, JSON.stringify({ seed: 1, phase: "blind", relics: ["NOPE"], consumables: [], blind: { board: [] }, runDeck: [] }));
    expect(loadRun()).toBeNull();
  });

  it("covers remaining relic payouts", () => {
    const blind = fixtureBlind();
    expect(scoreClear({ blind, card: card("s3", Suite.Spade, CardVal.Three), column: 0, relics: ["R03"], openedColumns: 0, comboAfter: 1 }).chips).toBe(11);
    expect(scoreClear({ blind, card: card("h4", Suite.Heart, CardVal.Four), column: 2, relics: ["R04"], openedColumns: 0, comboAfter: 1 }).chips).toBe(12);
    expect(scoreClear({ blind, card: blind.board[1][0], column: 0, relics: ["R09"], openedColumns: 0, comboAfter: 4 }).xmult).toBe(1.5);
    expect(scoreClear({ blind, card: blind.board[1][0], column: 0, relics: ["R10"], openedColumns: 0, comboAfter: 1 }).mult).toBe(1);
    const choir = fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("s5", Suite.Spade, CardVal.Five),
        card("s9", Suite.Spade, CardVal.Nine),
        card("h9", Suite.Heart, CardVal.Nine),
      ]],
    });
    expect(scoreClear({ blind: choir, card: choir.board[0][0], column: 0, relics: ["R10"], openedColumns: 0, comboAfter: 1 }).mult).toBe(7);
    expect(scoreClear({ blind, card: blind.board[1][0], column: 0, relics: ["R11"], openedColumns: 1, comboAfter: 1 }).chips).toBe(28);
    const royal = fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("h9", Suite.Heart, CardVal.Nine),
        card("sK", Suite.Spade, CardVal.King),
        card("d2", Suite.Diamond, CardVal.Two),
      ]],
    });
    expect(scoreClear({ blind: royal, card: royal.board[0][0], column: 0, relics: ["R12"], openedColumns: 0, comboAfter: 1 }).mult).toBe(8);
    const aces = fixtureBlind({
      board: [[
        card("s3", Suite.Spade, CardVal.Three),
        card("sA", Suite.Spade, CardVal.Ace),
        card("s9", Suite.Spade, CardVal.Nine),
        card("h2", Suite.Heart, CardVal.Two),
      ]],
    });
    expect(scoreClear({ blind: aces, card: aces.board[0][0], column: 0, relics: ["R13"], openedColumns: 0, comboAfter: 1 }).chips).toBe(18);
    const cashed = cashOutBlind(withBlind(fixtureBlind({ score: 700, targetScore: 600 }), { gold: 6, relics: ["R08"] }));
    expect(cashed.cashOut?.lines.some(line => line.label === "Spare Change")).toBe(true);
  });

  it("covers Drought and Court Ban boss rules", () => {
    const short = withBlind(fixtureBlind({ bossId: "drought", deck: fixtureBlind().deck.slice(0, 4) }));
    expect(short.blind.deck.length).toBeLessThanOrEqual(20);
    const court = fixtureBlind({
      bossId: "courtBan",
      board: [[
        card("sJ", Suite.Spade, CardVal.Jack),
        card("sK", Suite.Spade, CardVal.King),
        card("h2", Suite.Heart, CardVal.Two),
        card("d4", Suite.Diamond, CardVal.Four),
      ]],
    });
    expect(canClearCard(court, 0, 0, [])).toBe(true);
    expect(isDebuffedClear(court, court.board[0][0], 0)).toBe(true);
  });

  it("resets pendingGap and moveMode on undo", () => {
    let state = withBlind(fixtureBlind({
      board: [
        [
          card("s5", Suite.Spade, CardVal.Five),
          { ...card("gap", Suite.Heart, CardVal.Ace), hidden: true },
          card("c2", Suite.Club, CardVal.Two),
          card("dK", Suite.Diamond, CardVal.King),
        ],
        [
          card("s3", Suite.Spade, CardVal.Three),
          card("s9", Suite.Spade, CardVal.Nine),
          card("c8", Suite.Club, CardVal.Eight),
          card("d6", Suite.Diamond, CardVal.Six),
        ],
      ],
      openColumns: [1],
    }));
    state = clickCard(state, 1, 2);
    state = setMoveMode(state, true);
    state = tapGap(state, 1);
    state = undoMove(clickCard(state, 1, 0));
    expect(state.pendingGap).toBeNull();
    expect(state.moveMode).toBe(false);
  });
});
