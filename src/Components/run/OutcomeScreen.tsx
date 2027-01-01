import * as React from "react";
import { motion } from "framer-motion";
import ReactConfetti from "react-confetti";
import { CashOutLine, RunState } from "../../Logic/run";
import { OutcomeKind, outcomeCopy, scoreRatio } from "./outcome";

const reducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const OutcomeScreen = ({
  kind,
  run,
  abandoned,
  primaryLabel,
  onPrimary,
  onClassic,
}: {
  kind: OutcomeKind;
  run: RunState;
  abandoned?: boolean;
  primaryLabel: string;
  onPrimary: () => void;
  onClassic: () => void;
}) => {
  const copy = outcomeCopy(kind, run, abandoned);
  const success = kind === "cashout" || kind === "victory";
  const ratio = scoreRatio(run.blind.score, run.blind.targetScore);
  const scale = Math.max(1, ratio);
  const fill = ratio / scale;
  const targetMark = 1 / scale;
  const still = reducedMotion();
  const [size, setSize] = React.useState({ width: window.innerWidth, height: window.innerHeight });
  const lines = run.cashOut?.lines ?? [];

  React.useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <div className={`outcome-screen ${success ? "success" : "defeat"} mood-${copy.mood}`}>
      {success && !still && copy.confetti > 0 && (
        <ReactConfetti
          width={size.width}
          height={size.height}
          numberOfPieces={copy.confetti}
          recycle={copy.mood === "victory" || copy.mood === "pure" || copy.mood === "boss"}
          gravity={0.22}
          colors={["#f6d365", "#f07167", "#34d399", "#fff8e8", "#fb7185", "#fbbf24"]}
        />
      )}

      <div className="outcome-body">
        <motion.div
          className="outcome-emblem"
          aria-hidden="true"
          animate={still ? undefined : success
            ? { y: [0, -12, 0], rotate: [0, -8, 8, 0], scale: [1, 1.08, 1] }
            : { y: [0, 6, 0], rotate: [-10, -16, -10] }}
          transition={still ? undefined : { duration: success ? 1.5 : 2.8, repeat: Infinity, ease: "easeInOut" }}
        >
          {copy.emblem}
        </motion.div>

        <p className="outcome-kicker">{copy.kicker}</p>
        <motion.h1
          initial={still ? false : { opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
        >
          {copy.headline}
        </motion.h1>
        <p className="outcome-subtitle">{copy.subtitle}</p>

        <div className="outcome-meter" aria-label={`Score ${run.blind.score} of ${run.blind.targetScore}`}>
          <div className="outcome-meter-track">
            <motion.span
              className={`outcome-meter-fill${ratio > 1 ? " overflowed" : ""}`}
              initial={still ? false : { width: 0 }}
              animate={{ width: `${fill * 100}%` }}
              transition={{ duration: still ? 0 : 0.85, ease: "easeOut" }}
            />
            <i className="outcome-meter-target" style={{ left: `${targetMark * 100}%` }} />
          </div>
          <div className="outcome-meter-labels">
            <span>{run.blind.score}</span>
            <span>Target {run.blind.targetScore}</span>
          </div>
        </div>

        {success && lines.length > 0 && (
          <div className="outcome-loot">
            {lines.map((line, index) => (
              <LootChip key={`${line.label}-${index}`} line={line} index={index} still={still} />
            ))}
            <motion.div
              className="outcome-gold-total"
              initial={still ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: still ? 0 : 0.15 + lines.length * 0.08 }}
            >
              Pocket ${run.gold}
            </motion.div>
          </div>
        )}

        {!success && (
          <p className="outcome-defeat-stats">
            Ante {run.ante} · Run score {run.runScore}
          </p>
        )}
      </div>

      <div className="outcome-actions">
        <button className="outcome-primary" onClick={onPrimary}>{primaryLabel}</button>
        <button className="outcome-ghost" onClick={onClassic}>Classic Mode</button>
      </div>
    </div>
  );
};

const LootChip = ({ line, index, still }: { line: CashOutLine; index: number; still: boolean }) => {
  const reward = line.gold > 0 ? `+$${line.gold}` : line.score ? `+${line.score}` : "";
  return (
    <motion.div
      className={`outcome-chip ${line.gold > 0 ? "gold" : "score"}`}
      initial={still ? false : { opacity: 0, y: -28, rotate: index % 2 === 0 ? -10 : 10, scale: 0.8 }}
      animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
      transition={{ delay: still ? 0 : 0.12 + index * 0.09, type: still ? "tween" : "spring", stiffness: 380, damping: 18 }}
    >
      <span>{line.label}</span>
      {reward && <strong>{reward}</strong>}
    </motion.div>
  );
};
