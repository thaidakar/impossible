import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { displayName, Suite } from "../../Logic/Deck";
import {
  abandonRun,
  beginConsumable,
  blindLabel,
  BOSS_BY_ID,
  buyShopItem,
  buyShopItemReplacing,
  cancelPendingGap,
  cancelTargeting,
  cashOutBlind,
  clickCard,
  CONSUMABLE_BY_ID,
  continueFromCashOut,
  createRun,
  drawCards,
  isDebuffedClear,
  isValidTarget,
  leaveShop,
  loadRun,
  loadStats,
  previewClear,
  recordRunEnd,
  recordRunStart,
  RELIC_BY_ID,
  remainingDraws,
  rerollCost,
  rerollCurrentShop,
  RunCard,
  RunState,
  saveRun,
  sellShopConsumable,
  sellShopRelic,
  setMoveMode,
  tapGap,
  targetScoreFor,
  undoMove,
} from "../../Logic/run";
import { canReplaceBuy } from "../../Logic/run/shop";
import { OutcomeScreen } from "./OutcomeScreen";
import { INTRO_STEPS, loadNudges, loadOnboarding, markIntroDone, markNudge, NudgeState } from "./onboarding";
import "./RunMode.css";

interface ScorePop {
  id: number;
  total: number;
  tag: string | null;
  x: number;
}

interface LastPlay {
  chips: number;
  mult: number;
  xmult: number;
  score: number;
}

function clearTag(juice: { combo?: number; labels?: string[] }): string | null {
  const labels = juice.labels ?? [];
  if (labels.some(label => label.indexOf("column") !== -1)) return "Column Clear!";
  if ((juice.combo ?? 0) >= 2) return `Streak ×${juice.combo}!`;
  if (labels.some(label => label.indexOf("Debuffed") !== -1)) return "Debuffed";
  return null;
}

const reducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const RunMode = ({ onClassic }: { onClassic: () => void }) => {
  const [run, setRun] = React.useState<RunState | null>(() => loadRun());
  const [stats, setStats] = React.useState(() => loadStats());
  const [inspect, setInspect] = React.useState<string | null>(null);
  const [confirmAbandon, setConfirmAbandon] = React.useState(false);
  const [abandoned, setAbandoned] = React.useState(false);
  const [receiptOpen, setReceiptOpen] = React.useState(false);
  const [replaceBuy, setReplaceBuy] = React.useState<{ kind: "relic" | "consumable"; index: number } | null>(null);
  const [scorePop, setScorePop] = React.useState<ScorePop | null>(null);
  const [lastPlay, setLastPlay] = React.useState<LastPlay | null>(null);
  const [introOpen, setIntroOpen] = React.useState(() => !loadOnboarding().introDone);
  const [introStep, setIntroStep] = React.useState(0);
  const [nudges, setNudges] = React.useState<NudgeState>(() => loadNudges());
  const [clearNudge, setClearNudge] = React.useState(false);
  const [targetNudge, setTargetNudge] = React.useState(false);
  const [bounce, setBounce] = React.useState<string[]>([]);
  const [bossFlash, setBossFlash] = React.useState<string | null>(null);
  const popupId = React.useRef(0);
  const recordedEnd = React.useRef(false);
  const longPress = React.useRef<number | null>(null);
  const longPressFired = React.useRef(false);

  const commit = React.useCallback((next: RunState) => {
    setRun(next);
    saveRun(next);
  }, []);

  React.useEffect(() => {
    if (!run) return;
    if ((run.phase === "won" || run.phase === "lost") && !recordedEnd.current) {
      recordedEnd.current = true;
      setStats(recordRunEnd(stats, run));
      saveRun(null);
    }
  }, [run, stats]);

  React.useEffect(() => {
    if (!run || run.phase !== "blind") return;
    const onKey = (event: KeyboardEvent) => {
      if (inspect !== null || confirmAbandon || replaceBuy || introOpen) return;
      if (event.key === " ") {
        event.preventDefault();
        commit(drawCards(run));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [run, commit, inspect, confirmAbandon, replaceBuy, introOpen]);

  React.useEffect(() => {
    if (!run?.juice || run.juice.kind !== "clear") return;
    const chips = run.juice.chips ?? 0;
    const mult = run.juice.mult ?? 1;
    const xmult = run.juice.xmult ?? 1;
    const score = run.juice.score ?? 0;
    const id = popupId.current++;
    setLastPlay({ chips, mult, xmult, score });
    setScorePop({
      id,
      total: score,
      tag: clearTag(run.juice),
      x: 18 + ((run.juice.column ?? 0) * 22),
    });
    if (!nudges.firstClear) setClearNudge(true);
    const labels = run.juice.labels ?? [];
    const triggered = run.relics.filter(relicId => labels.some(label => label.indexOf(RELIC_BY_ID[relicId].name) !== -1));
    if (!reducedMotion()) {
      triggered.forEach((relicId, index) => {
        window.setTimeout(() => setBounce(prev => [...prev, relicId]), Math.min(300, index * 60));
      });
    }
    const timer = window.setTimeout(() => {
      setScorePop(null);
      setBounce([]);
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [run?.juice, run?.relics, nudges.firstClear]);

  React.useEffect(() => {
    if (!run || run.phase !== "blind") return;
    if (run.blind.score >= run.blind.targetScore && !nudges.firstTarget) setTargetNudge(true);
  }, [run, nudges.firstTarget]);

  React.useEffect(() => {
    if (run?.blind.bossId && run.phase === "blind" && run.blind.score === 0 && run.blind.cleared === 0) {
      const boss = BOSS_BY_ID[run.blind.bossId];
      setBossFlash(`${boss.name}: ${boss.twist}`);
      const timer = window.setTimeout(() => setBossFlash(null), 1800);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [run?.blind.bossId, run?.ante, run?.blindIndex, run?.phase, run?.blind.score, run?.blind.cleared]);

  const startRun = () => {
    recordedEnd.current = false;
    setAbandoned(false);
    setConfirmAbandon(false);
    const next = createRun();
    setStats(recordRunStart(stats));
    commit(next);
  };

  const intro = introOpen ? (
    <div className="run-overlay-panel run-intro">
      <div className="run-sheet run-cashout-panel">
        <p className="run-intro-step">Step {introStep + 1} of {INTRO_STEPS.length}</p>
        <h2>{INTRO_STEPS[introStep].title}</h2>
        <p>{INTRO_STEPS[introStep].body}</p>
        <div className="run-menu-stack">
          {introStep < INTRO_STEPS.length - 1 ? (
            <button className="run-price" onClick={() => setIntroStep(step => step + 1)}>Next</button>
          ) : (
            <button className="run-price" onClick={() => {
              markIntroDone();
              setIntroOpen(false);
            }}>Let's play</button>
          )}
          <button className="run-undo" onClick={() => {
            markIntroDone();
            setIntroOpen(false);
          }}>Skip</button>
        </div>
      </div>
    </div>
  ) : null;

  if (!run) {
    return (
      <div className="run-start">
        <h1>Impossible Run</h1>
        <p>Clear to score Chips × Mult. Chain Clears without Dealing to raise Combo. Beat the Target, then Cash Out or push for Overscore and a Pure Clear.</p>
        <button onClick={startRun}>Start Run</button>
        <button className="ghost" onClick={onClassic}>Classic Mode</button>
        <button className="ghost" onClick={() => {
          setIntroStep(0);
          setIntroOpen(true);
        }}>How Run Mode Works</button>
        <p>Best Ante {stats.bestAnte} · Best score {stats.bestRunScore} · Wins {stats.runsWon}</p>
        {intro}
      </div>
    );
  }

  if (run.phase === "won" || run.phase === "lost") {
    return (
      <OutcomeScreen
        kind={run.phase === "won" ? "victory" : abandoned ? "abandon" : "defeat"}
        run={run}
        abandoned={abandoned}
        primaryLabel="Deal Again"
        onPrimary={startRun}
        onClassic={onClassic}
      />
    );
  }

  const targetReady = run.blind.score >= run.blind.targetScore;
  const drawsLeft = remainingDraws(run.blind.deck.length, run.blind.bossId);
  const preview = run.blind.combo;
  const overlap = run.blind.board.length >= 6 ? -78 : run.blind.board.length >= 5 ? -70 : -58;
  const targetingId = run.targeting ? run.consumables[run.targeting.consumableIndex] : undefined;
  const targetingDef = targetingId ? CONSUMABLE_BY_ID[targetingId] : undefined;

  const onCardTap = (row: number, column: number) => {
    commit(clickCard(run, row, column));
  };

  const onGapTap = (column: number) => {
    commit(tapGap(run, column));
  };

  const pointerDown = (row: number, column: number) => {
    longPressFired.current = false;
    longPress.current = window.setTimeout(() => {
      const card = run.blind.board[row]?.[column];
      if (card && !card.hidden && !card.faceDown) {
        longPressFired.current = true;
        setInspect(`${displayName(card.val)}${card.suite}${isDebuffedClear(run.blind, card, column) ? " · Debuffed, scores 0" : ""}`);
      }
    }, 420);
  };

  const pointerUp = () => {
    if (longPress.current) {
      window.clearTimeout(longPress.current);
      longPress.current = null;
    }
  };

  const bossChip = (() => {
    if (!run.blind.bossId) return null;
    const twist = BOSS_BY_ID[run.blind.bossId].twist;
    if (run.blind.bossId === "pillar" && run.blind.bossMeta.lockedColumn !== undefined) {
      return `${twist} Column ${run.blind.bossMeta.lockedColumn + 1} is locked.`;
    }
    if (run.blind.bossId === "monochrome" && run.blind.bossMeta.allowedColor) {
      return `${twist} Only ${run.blind.bossMeta.allowedColor} scores.`;
    }
    return twist;
  })();

  return (
    <div className="run-shell">
      <header className="run-hud">
        <div className="run-hud-main">
          <div className="run-kicker">
            <span>{blindLabel(run.ante, run.blind.kind, run.blind.bossId)}</span>
            {bossChip && <span className="run-boss-chip">{bossChip}</span>}
          </div>
          <div className="run-scoreline">
            <span className="run-score">{run.blind.score}</span>
            <span className="run-target">/ {run.blind.targetScore}</span>
            <span className="run-pill chips">{preview > 0 ? `Combo ${preview}` : "Chips × Mult"}</span>
          </div>
          <div className="run-bar"><span style={{ width: `${Math.min(100, (run.blind.score / run.blind.targetScore) * 100)}%` }} /></div>
          {lastPlay && (
            <div className="run-last-play" aria-live="polite">
              <span className="run-last-play-label">Last Clear</span>
              <strong>
                {lastPlay.chips} × {lastPlay.mult}
                {lastPlay.xmult > 1 ? ` × ${lastPlay.xmult}` : ""} = +{lastPlay.score}
              </strong>
              <span className="run-last-play-hint">Value × Streak</span>
            </div>
          )}
          {clearNudge && (
            <button className="run-nudge" onClick={() => {
              setNudges(markNudge("firstClear"));
              setClearNudge(false);
            }}>
              Nice! Card Value × Streak = Points. Chain another clear to boost your Streak!
            </button>
          )}
        </div>
        <div className="run-hud-side">
          <span className="run-pill combo">🔥 {run.blind.combo}</span>
          <span className="run-pill gold">${run.gold}</span>
          <button className="run-menu-btn" onClick={() => setInspect("menu")} aria-label="Run menu">☰</button>
        </div>
      </header>

      <div className="run-tray">
        {Array.from({ length: run.relicSlots }).map((_, index) => {
          const id = run.relics[index];
          const def = id ? RELIC_BY_ID[id] : undefined;
          return (
            <button
              key={`relic-${index}`}
              className={`run-slot${def ? "" : " empty"}${id && bounce.indexOf(id) !== -1 ? " bounce" : ""}`}
              onClick={() => def && setInspect(`${def.name}: ${def.blurb}`)}
            >
              {def?.glyph ?? "·"}
            </button>
          );
        })}
        {Array.from({ length: run.consumableSlots }).map((_, index) => {
          const id = run.consumables[index];
          const def = id ? CONSUMABLE_BY_ID[id] : undefined;
          return (
            <button
              key={`con-${index}`}
              className={`run-slot consumable${def ? "" : " empty"}`}
              onClick={() => {
                if (!def) return;
                if (run.phase === "blind") commit(beginConsumable(run, index));
                else setInspect(`${def.name}: ${def.blurb}`);
              }}
            >
              {def?.glyph ?? "·"}
            </button>
          );
        })}
      </div>

      {run.blind.openColumns.length > 0 && run.blind.bossId !== "lock" && run.phase === "blind" && !targetingDef && !bossFlash && (
        <div className="run-banner">
          <span>
            {run.pendingGap !== null && run.pendingGap !== undefined
              ? "Tap a card to move it into the open column."
              : run.moveMode
                ? "Move mode: tap a card to slide it into the gap."
                : "A column is open. Switch to Move, or tap the gap then a card."}
          </span>
          {run.pendingGap !== null && run.pendingGap !== undefined ? (
            <button className="run-cancel" onClick={() => commit(cancelPendingGap(run))}>Cancel</button>
          ) : (
            <div className="run-toggle">
              <button className={!run.moveMode ? "on" : ""} onClick={() => commit(setMoveMode(run, false))}>Clear</button>
              <button className={run.moveMode ? "on" : ""} onClick={() => commit(setMoveMode(run, true))}>Move</button>
            </div>
          )}
        </div>
      )}

      {(targetingDef || bossFlash) && (
        <div className="run-banner">
          <span>{bossFlash ?? targetingDef?.banner}</span>
          {targetingDef && (
            <button className="run-cancel" onClick={() => commit(cancelTargeting(run))}>Cancel</button>
          )}
        </div>
      )}

      {run.blind.peek && (
        <div className="run-banner">
          <span>Next draw: {run.blind.peek.map(card => `${displayName(card.val)}${card.suite}`).join(" ")}</span>
        </div>
      )}

      <div className="run-board-wrap">
        <div className="run-board" style={{ ["--overlap" as string]: `${overlap}px` }}>
          {[0, 1, 2, 3].map(column => (
            <div className="run-col" key={`col-${column}`}>
              {run.blind.board.map((row, ridx) => {
                const card = row[column];
                return (
                  <RunCardView
                    key={card.id}
                    card={card}
                    row={ridx}
                    column={column}
                    run={run}
                    stacked={ridx > 0}
                    onTap={() => {
                      if (longPressFired.current) {
                        longPressFired.current = false;
                        return;
                      }
                      if (card.hidden && run.blind.openColumns.indexOf(column) !== -1 && ridx === 0) onGapTap(column);
                      else onCardTap(ridx, column);
                    }}
                    onPointerDown={() => pointerDown(ridx, column)}
                    onPointerUp={pointerUp}
                  />
                );
              })}
            </div>
          ))}
        </div>
        <div className="run-juice">
          <AnimatePresence>
            {scorePop && (
              <motion.div
                key={scorePop.id}
                className="run-popup score"
                style={{ left: `${scorePop.x}%`, top: "38%" }}
                initial={reducedMotion() ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <strong>+{scorePop.total}</strong>
                {scorePop.tag && <span>{scorePop.tag}</span>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {inspect && inspect !== "menu" && (
        <div className="run-sheet run-inspect" onClick={() => setInspect(null)}>
          {inspect}
        </div>
      )}

      {inspect === "menu" && (
        <div className="run-overlay-panel">
          <div className="run-sheet run-cashout-panel">
            <h2>Run paused</h2>
            <p>Your Blind is saved. Classic Mode stays one tap away.</p>
            <div className="run-menu-stack">
              <button className="run-price" onClick={() => setInspect(null)}>Keep playing</button>
              <button className="run-undo" onClick={() => {
                setInspect(null);
                setIntroStep(0);
                setIntroOpen(true);
              }}>How Run Mode Works</button>
              <button className="run-undo" onClick={onClassic}>Classic Mode</button>
              <button className="run-deal" onClick={() => {
                setInspect(null);
                setConfirmAbandon(true);
              }}>Abandon run</button>
            </div>
          </div>
        </div>
      )}

      <div className="run-bottom">
        <button
          className="run-undo"
          disabled={run.blind.undosLeft <= 0 || run.undoStack.length === 0}
          onClick={() => {
            setScorePop(null);
            setBounce([]);
            commit(undoMove(run));
          }}
        >
          ↺{run.blind.undosLeft}
        </button>
        <button
          className="run-deal"
          disabled={run.blind.deck.length === 0}
          onClick={() => commit(drawCards(run))}
        >
          Deal · {drawsLeft} left · resets Combo
        </button>
        <button
          className="run-cash"
          disabled={!targetReady}
          onClick={() => commit(cashOutBlind(run))}
        >
          Cash Out
        </button>
      </div>

      {targetNudge && run.phase === "blind" && (
        <button className="run-nudge run-nudge-cash" onClick={() => {
          setNudges(markNudge("firstTarget"));
          setTargetNudge(false);
        }}>
          Target beat! Cash Out now for bonus Gold, or keep clearing for Overscore!
        </button>
      )}

      {run.phase === "cashout" && run.cashOut && (
        <div className="run-overlay-panel outcome-overlay">
          <OutcomeScreen
            kind="cashout"
            run={run}
            primaryLabel={run.ante >= 8 && run.blind.kind === "boss" ? "Claim Victory" : "Open Shop"}
            onPrimary={() => commit(continueFromCashOut(run))}
            onClassic={onClassic}
          />
        </div>
      )}

      {run.phase === "shop" && run.shop && (
        <div className="run-overlay-panel">
          <div className="run-shop">
            {!nudges.firstShop && (
              <button className="run-nudge" onClick={() => setNudges(markNudge("firstShop"))}>
                Spend Gold on Relics (permanent passives) or Consumables (one-use powers).
              </button>
            )}
            <div className="run-shop-top">
              <span className="run-pill gold">${run.gold}</span>
              {run.cashOut && (
                <button className="run-receipt" onClick={() => setReceiptOpen(open => !open)}>
                  +${run.cashOut.goldGained}
                </button>
              )}
              <button className="run-price" onClick={() => {
                setReplaceBuy(null);
                commit(rerollCurrentShop(run));
              }}>
                Reroll ${rerollCost(run.shop.rerolls)}
              </button>
            </div>
            {replaceBuy && (
              <div className="run-banner">
                <span>Tap an owned {replaceBuy.kind} to sell and replace it.</span>
                <button className="run-cancel" onClick={() => setReplaceBuy(null)}>Cancel</button>
              </div>
            )}
            {receiptOpen && run.cashOut && (
              <div className="run-sheet">
                {run.cashOut.lines.map(line => (
                  <p key={line.label}>{line.label}: {line.gold ? `+$${line.gold}` : ""} {line.score ? `+${line.score}` : ""}</p>
                ))}
              </div>
            )}
            <div className="run-shop-list">
              {run.shop.relics.map((offer, index) => {
                const def = RELIC_BY_ID[offer.defId as keyof typeof RELIC_BY_ID];
                return (
                  <div className="run-shop-row" key={`shop-r-${index}`}>
                    <span>{def.glyph}</span>
                    <div>
                      <h3>{def.name}</h3>
                      <p>{def.blurb}</p>
                    </div>
                    <button
                      className="run-price"
                      disabled={offer.sold}
                      onClick={() => {
                        if (run.relics.length >= run.relicSlots) {
                          const affordable = run.relics.some((_, replaceIndex) => canReplaceBuy(run, "relic", index, replaceIndex));
                          if (affordable) setReplaceBuy({ kind: "relic", index });
                        } else commit(buyShopItem(run, "relic", index));
                      }}
                    >
                      {offer.sold ? "Sold" : `$${offer.price}`}
                    </button>
                  </div>
                );
              })}
              {run.shop.consumables.map((offer, index) => {
                const def = CONSUMABLE_BY_ID[offer.defId as keyof typeof CONSUMABLE_BY_ID];
                return (
                  <div className="run-shop-row" key={`shop-c-${index}`}>
                    <span>{def.glyph}</span>
                    <div>
                      <h3>{def.name}</h3>
                      <p>{def.blurb}</p>
                    </div>
                    <button
                      className="run-price"
                      disabled={offer.sold}
                      onClick={() => {
                        if (run.consumables.length >= run.consumableSlots) {
                          const affordable = run.consumables.some((_, replaceIndex) => canReplaceBuy(run, "consumable", index, replaceIndex));
                          if (affordable) setReplaceBuy({ kind: "consumable", index });
                        } else commit(buyShopItem(run, "consumable", index));
                      }}
                    >
                      {offer.sold ? "Sold" : `$${offer.price}`}
                    </button>
                  </div>
                );
              })}
              <div className="run-sheet">
                <p>Owned Relics — tap to sell</p>
                {run.relics.map((id, index) => (
                  <button key={id} className="run-price" onClick={() => {
                    if (replaceBuy?.kind === "relic") {
                      if (!canReplaceBuy(run, "relic", replaceBuy.index, index)) return;
                      commit(buyShopItemReplacing(run, "relic", replaceBuy.index, index));
                      setReplaceBuy(null);
                    } else {
                      commit(sellShopRelic(run, index));
                    }
                  }}>
                    {RELIC_BY_ID[id].glyph} {RELIC_BY_ID[id].name} · sell ${Math.max(1, Math.floor(RELIC_BY_ID[id].cost / 2))}
                  </button>
                ))}
                <p>Owned Consumables — tap to sell</p>
                {run.consumables.map((id, index) => (
                  <button key={`${id}-${index}`} className="run-price" onClick={() => {
                    if (replaceBuy?.kind === "consumable") {
                      if (!canReplaceBuy(run, "consumable", replaceBuy.index, index)) return;
                      commit(buyShopItemReplacing(run, "consumable", replaceBuy.index, index));
                      setReplaceBuy(null);
                    } else {
                      commit(sellShopConsumable(run, index));
                    }
                  }}>
                    {CONSUMABLE_BY_ID[id].glyph} {CONSUMABLE_BY_ID[id].name}
                  </button>
                ))}
              </div>
            </div>
            <div className="run-shop-bottom">
              <button className="run-undo" onClick={() => setConfirmAbandon(true)}>Abandon</button>
              <button className="run-cash" onClick={() => {
                setReplaceBuy(null);
                commit(leaveShop(run));
              }}>
                {run.blindIndex === 0
                  ? `Next · Big ${targetScoreFor(run.ante, "big")}`
                  : run.blindIndex === 1
                    ? `Next · Boss ${targetScoreFor(run.ante, "boss")}`
                    : `Next · Ante ${run.ante + 1} · ${targetScoreFor(run.ante + 1, "small")}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {introOpen && (
        <div className="run-overlay-panel run-intro">
          <div className="run-sheet run-cashout-panel">
            <p className="run-intro-step">Step {introStep + 1} of {INTRO_STEPS.length}</p>
            <h2>{INTRO_STEPS[introStep].title}</h2>
            <p>{INTRO_STEPS[introStep].body}</p>
            <div className="run-menu-stack">
              {introStep < INTRO_STEPS.length - 1 ? (
                <button className="run-price" onClick={() => setIntroStep(step => step + 1)}>Next</button>
              ) : (
                <button className="run-price" onClick={() => {
                  markIntroDone();
                  setIntroOpen(false);
                }}>Let's play</button>
              )}
              <button className="run-undo" onClick={() => {
                markIntroDone();
                setIntroOpen(false);
              }}>Skip</button>
            </div>
          </div>
        </div>
      )}

      {confirmAbandon && (
        <div className="run-overlay-panel">
          <div className="run-sheet run-cashout-panel">
            <h2>Abandon this run?</h2>
            <p>The current Blind and Shop progress will be lost.</p>
            <div className="run-menu-stack">
              <button className="run-price" onClick={() => setConfirmAbandon(false)}>Keep playing</button>
              <button className="run-deal" onClick={() => {
                setAbandoned(true);
                setConfirmAbandon(false);
                commit(abandonRun(run));
              }}>Abandon run</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const RunCardView = ({
  card,
  row,
  column,
  run,
  stacked,
  onTap,
  onPointerDown,
  onPointerUp,
}: {
  card: RunCard;
  row: number;
  column: number;
  run: RunState;
  stacked: boolean;
  onTap: () => void;
  onPointerDown: () => void;
  onPointerUp: () => void;
}) => {
  const hidden = !!card.hidden;
  const gap = hidden && row === 0;
  const targetingId = run.targeting ? run.consumables[run.targeting.consumableIndex] : undefined;
  const targetable = targetingId ? isValidTarget(run, targetingId, row, column) : false;
  const preview = !hidden && !card.faceDown ? previewClear(run, row, column) : null;
  const red = card.suite === Suite.Heart || card.suite === Suite.Diamond;
  const classes = [
    "run-card",
    stacked ? "stacked" : "",
    gap ? "gap" : "",
    hidden && !gap ? "cleared" : "",
    card.faceDown ? "facedown" : "",
    red && !card.faceDown && !hidden ? "red" : "",
    card.val === "14" && row === 0 && !hidden && !card.faceDown ? "gold-ace" : "",
    preview ? "legal" : "",
    targetable ? "targetable" : "",
    !hidden && !card.faceDown && isDebuffedClear(run.blind, card, column) ? "debuffed" : "",
  ].filter(Boolean).join(" ");

  return (
    <motion.button
      layout={!reducedMotion()}
      className={classes}
      onClick={onTap}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      aria-label={hidden ? "empty column" : card.faceDown ? "face-down card" : `${displayName(card.val)} ${card.suite}`}
    >
      {!hidden && !card.faceDown && (
        <>
          <span>{displayName(card.val)}</span>
          <span>{card.suite}</span>
        </>
      )}
    </motion.button>
  );
};
