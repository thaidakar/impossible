# Impossible — Game Design Document

**Working title:** Impossible  
**Document status:** Design alignment draft for review  
**Product version at writing:** 1.5.0 (`package.json`)  
**Audience:** Design, engineering, and production  
**Scope:** Transform the existing 4-column Aces Up puzzle into a Balatro-style roguelike run, while keeping Classic Mode and the solver intact.

This document is grounded in the current repository:

| Area | Source of truth today |
| --- | --- |
| Board engine | `src/Logic/Game.ts` (`GameState`, `drawRow`, `canClick`, `canRemove`, `handleCardClick`, `handleMoveUp`, `addRowToGame`, `undoGame`, `hasWon`) |
| Cards | `src/Logic/Deck.ts` (`Suite`, `CardVal`, `Card`, `shuffleDeck`, `GetNextCard`) |
| Solver / Classic deals | `src/Logic/GameSolver.ts`, `src/Logic/SolvableDecks.ts`, `src/Logic/SolvableSolutions.ts` |
| UI | `src/App.tsx`, `src/App.css`, Chakra UI 2, Framer Motion 6.5.1 (already a dependency) |
| Meta today | `src/Components/AchievementsModal.tsx` (`localStorage` key `achievements`) |
| Tutorial | `src/Components/TutorialModal.tsx` |
| Tests | `src/Logic/Game.test.ts`, `src/Logic/GameSolver.test.ts`, `src/Components/AchievementsModal.test.tsx`, `src/App.test.tsx` |
| Hosting | Live site is GitHub Pages at `https://thaidakar.github.io/impossible`, matching `package.json` `"homepage"`. Cloudflare Pages and D1 are not set up. |
| CI | `.github/workflows/ci.yml` — `npm test -- --watchAll=false` and `npm run build` on Node 22 |

An unmerged exploration on `feat/roguelite-cloudflare-backend` added a row-limit fail state, shard Sanctum upgrades, and a D1 profile/leaderboard. This GDD replaces that loop with an Ante / Blind / Shop structure. That branch’s D1 work is **not** live. Core Run Mode, Meta-Progression, Codex, and Run History ship as a static GitHub Pages client with `localStorage`. Cloudflare Pages Functions and D1 stay an optional future upgrade if cross-device sync or global leaderboards are ever wanted.

---

## Table of contents

1. [Vision & Design Pillars](#1-vision--design-pillars)
2. [Core Run Loop & Structure](#2-core-run-loop--structure)
3. [Scoring Engine](#3-scoring-engine)
4. [Economy & Shop](#4-economy--shop)
5. [Buildcraft Catalog](#5-buildcraft-catalog)
6. [Meta-Progression & Replayability](#6-meta-progression--replayability)
7. [Game Feel & Mobile/Desktop UX](#7-game-feel--mobiledesktop-ux)
8. [Technical Architecture & Phased Roadmap](#8-technical-architecture--phased-implementation-roadmap)
9. [Open tuning questions](#9-open-tuning-questions)

---

## 1. Vision & Design Pillars

### 1.1 Fantasy

Impossible is a tactile, four-column card table. The player reads the bottom row, clears a card when a higher card of the same suit is showing in another column, opens columns, slides cards into those gaps, and draws the next row. That loop is already in the product: tap to clear or move, right-click / long-press to force a move, Space or the red deal button to draw, one-step undo, and a gold border on Aces sitting on the top row (`src/App.css` `.golden`).

Classic Mode asks a binary question: can this deal be reduced to four Aces? The current client answers that fairly. `createSolvableDeal()` permutes one of sixteen solver-verified decks (9,216 distinct deals) and, if the player runs dry, **Show winning path** replays a stored solution.

Run Mode asks a different question: how far can this build climb? Each Blind is a scored Aces Up deal. Clears pay Chips × Mult. Relics, consumables, and deck sculpting change what a good line looks like. The run ends when a Blind’s Target Score is missed, or when Ante 8’s Boss falls and the player either cashes out or continues into Endless.

### 1.2 Design pillars

1. **Keep the table.** Four columns, bottom-row interaction, same-suit higher-card clears, open-column moves, and four-card draws stay the physical language of the game. New systems hang off those verbs.
2. **Score the line, then climb.** A Blind is won by reaching a Target Score. A Pure Clear (four Aces, empty deck) is a jackpot, and it is optional.
3. **Builds over perfect information.** Relics, consumables, enhancements, and Boss twists create distinct runs. Classic Mode keeps guaranteed-solvable deals and the solver.
4. **Readable juice.** Every Chip, Mult, Relic trigger, and gold tick is visible on the 4-column board, on a phone as well as a desktop.
5. **Classic stays Classic.** `src/Logic/Game.ts` remains the Classic engine. Run Mode wraps or forks board rules behind a separate run layer so existing unit tests keep passing.
6. **Fully client-side on GitHub Pages.** Achievements already persist in `localStorage`. Run Mode, unlocks, Codex, Run History, and Daily seeds all work in the browser with no backend. Cloudflare Pages Functions and D1 are an optional later upgrade for cross-device sync or global leaderboards.

### 1.3 Modes

| Mode | Deal source | Win condition | Undo | Solver |
| --- | --- | --- | --- | --- |
| **Classic** | `createSolvableDeal()` | `hasWon`: one row of four Aces, empty deck | Unlimited one-step, current `undoGame` | Show winning path |
| **Run** | Seeded shuffle of the run deck | Blind score ≥ Target Score | Limited per Blind (see §3.7) | Disabled |
| **Daily Run** | Shared UTC date seed, computed in the client | Same as Run; personal best stored locally | Same as Run | Disabled |
| **Endless** | Continues after Ante 8 Boss | Highest Ante / score before a missed Blind | Same as Run | Disabled |

Classic Mode remains the default launch experience until Run Mode’s vertical slice is playable. A title screen then offers Classic, Run, Daily, and Codex.

### 1.4 What stays from the current game

- Rank order: 2–10, Jack 11, Queen 12, King 13, Ace 14 (`CardVal` in `Deck.ts`).
- Aces cannot be cleared under standard rules (`canRemove` returns false for Ace).
- Only the bottom-most visible card of a column is clickable (`canClick`).
- A clear hides the card, increments `cleared`, drops fully hidden rows, and records the column in `openColumns` when the top-row card is cleared.
- A move places a visible card into `openColumns[0]` and cannot move a hidden card or a top-row card.
- A draw gives each column exactly one card, filling the topmost hidden cell or adding a new bottom row, then clears `openColumns`.
- Hidden Ace placeholders (`HIDDEN_ACE` in `Game.ts`) remain a Classic implementation detail. Run Mode uses the same board representation so draw/fill logic stays shared.
- Achievements for Classic wins, losses, simultaneous column clears, and first-hand clears stay on the Classic path. Solution replay still does not tick achievements (`isSolutionReplay`).

### 1.5 Success criteria for the design

- A new player can finish Ante 1 on the Standard Deck with no Relics by clearing efficiently and keeping Combo Streaks alive.
- Ante 4 and later require a coherent Relic / enhancement plan.
- Boss Blinds change decisions on the four-column board, rather than only raising the Target Score.
- Classic Mode, solver tests, and achievement tests remain green throughout.

---

## 2. Core Run Loop & Structure

### 2.1 Run shape

A Run is **8 Antes**. Each Ante has **3 Blinds**:

| Blind | Role | Shop after? |
| --- | --- | --- |
| Small | Warm-up Target Score | Yes |
| Big | Higher Target Score | Yes |
| Boss | Target Score + a board/rule twist | Yes, then next Ante |

Clearing Ante 8’s Boss wins the Run. The player may then enter **Endless Mode**: Antes 9, 10, … with the same Small / Big / Boss cadence and a steeper score curve. Endless continues until a Blind is missed.

Each Blind is a fresh deal from the **run deck** (starting as a standard 52-card deck, then sculpted). The Classic initial deal is preserved: four rows of four, 36 cards left, nine draws remaining.

```
Start Run
  → pick Starter Deck + Stake
  → Ante 1 Small Blind
      Deal → Play (Clear / Move / Draw / Consumable)
      → Blind Resolution
      → Cash Out
      → Shop
  → Big Blind → Shop
  → Boss Blind → Shop
  → Ante 2 … Ante 8 Boss
  → Run Win → optional Endless
```

### 2.2 Round flow (one Blind)

1. **Deal.** Shuffle the run deck with the run RNG. Deal four rows using the same fill rules as `createNewGame` / `drawRow`. Apply Boss modifiers (blocked column, short deck, extra starting rows, and so on). Show the Target Score, Blind name, and remaining draws.
2. **Play.** The player Clears, Moves, Draws, uses a Consumable, or (once the Target Score is met) chooses **Cash Out**. Combo Streak, Relic triggers, and the live score update after every scoring event.
3. **Blind Resolution.** The Blind ends when any of the following is true:
   - The player cashes out after meeting the Target Score.
   - The deck is empty, **no legal Clear remains, and no legal Move remains** (and no held Consumable can create a Clear or a Move). Score is compared to the Target.
   - A Pure Clear is achieved (`hasWon` shape: one row of four Aces, empty deck). Resolution is automatic and awards the Pure Clear bonuses.
4. **Cash Out.** Pay Gold (§4). Show a breakdown: base Blind reward, unused-draw bonus, interest, Pure Clear, Relic payouts.
5. **Shop.** Buy Relics, Consumables, packs, and vouchers. Reroll, sell, then leave for the next Blind.
6. **Next Blind.** Advance Small → Big → Boss → next Ante Small. Boss rules expire when the Boss Blind ends.

If Resolution score is below the Target Score, the Run ends. Endless records the Ante reached.

### 2.3 Target Score scaling

Run Mode deals are random seeded shuffles, not Classic solver deals. Target Scores are calibrated against a 3,000-deal Monte Carlo of Standard 52-card shuffles played to exhaustion with a greedy policy (clear when legal, preferring column-opens and lower ranks; move only when it creates a Clear; otherwise Draw). No Relics, White Stake.

| Percentile | Clears | Blind score |
| --- | ---: | ---: |
| 10th | 23 | 365 |
| 25th | 28 | 529 |
| 50th | 33 | 854 |
| 75th | ~38 | 1,289 |
| Mean | 32.8 | ~940 |

Beat rates for that greedy no-Relic line: 300 → 94.7%, 450 → 82.4%, 600 → 68.8%, 550 → 73.0%, 850 → 50.4%, 1,100 → 35.3%. Ante 1 Small sits just under the 10th percentile so a stalled deal can still fail. Ante 2 Big / Boss expect Shop Relics.

Let `ante` be 1-based. Small Blind base:

```
Small(ante) = roundTo50( 300 * 1.75^(ante-1) )
Big(ante)   = roundTo50( Small(ante) * 1.5 )
Boss(ante)  = roundTo50( Small(ante) * 2.0 )
```

`roundTo50(x)` rounds to the nearest 50. Exact halfway values round **up** (525 → 550, 825 → 850). The same rule applies to every Ante, including Endless.

| Ante | Small | Big | Boss |
| --- | ---: | ---: | ---: |
| 1 | 300 | 450 | 600 |
| 2 | 550 | 850 | 1,100 |
| 3 | 900 | 1,350 | 1,800 |
| 4 | 1,600 | 2,400 | 3,200 |
| 5 | 2,800 | 4,200 | 5,600 |
| 6 | 4,900 | 7,350 | 9,800 |
| 7 | 8,600 | 12,900 | 17,200 |
| 8 | 15,100 | 22,650 | 30,200 |

Endless continues the same formula. Ante 9 Small is 26,400; Ante 12 Small is 141,450. xMult Relics and Glass / Steel enhancements are the intended Endless tools.

Stakes multiply every Target Score (§6.2), then `roundTo50` is applied again.

### 2.4 Worked Ante 1 Small example

A median random Standard deal, no Relics, greedy play to exhaustion:

- 33 clears, score about 850.
- Combo Mult on a streak: first clear ×1, second ×2, third ×3, then reset on Draw.
- Column-open BoardChips add 15 / 25 / 40 on the Clear that opens 1 / 2 / 3 columns.

Ante 1 Small at 300 is below the 10th-percentile score (365), so a typical line passes and a badly stalled deal can still miss. Ante 1 Big at 450 and Boss at 600 sit between the 10th and 25th percentiles: Combo Streaks and column opens decide those Blinds. The earlier “26 × 8 × 1.8 ≈ 375” sketch under-counted Combo Mult and is retired.

### 2.5 Skip (Small and Big only)

Before a Small or Big Blind, the player may **Skip** and take a Tag instead of playing. Boss Blinds cannot be skipped.

| Tag | Effect |
| --- | --- |
| **Purse** | +$8 immediately |
| **Scout** | Next shop Relic is one rarity higher |
| **Sleeve** | Gain a random Common Consumable |
| **Marker** | Next Blind’s Target Score is 20% lower |
| **Double Down** | Next played Blind pays double Gold; Target Score +25% |

Skip is a greed valve. **Skip Tags ship in Milestone 2**, together with the full 8-Ante loop. Milestone 1 Antes 1–2 always play Small and Big; there is no Skip button in that slice.

### 2.6 Boss Blind catalog

Bosses are chosen from the catalog with the run RNG, without replacement within a Run until the catalog is exhausted. Endless reshuffles. Each Boss changes the four-column table.

**Ante 1 Boss pool** is only **The Lock** and **The Drought**. **The Monochrome** and **The Pillar** enter from Ante 2 onward. Milestone 1 therefore uses Lock / Drought on the Ante 1 Boss, and may roll Monochrome / Pillar on the Ante 2 Boss.

| # | Name | Twist | Why it fits this board |
| --- | --- | --- | --- |
| 1 | **The Lock** | Open-column Moves are disabled. Clears still open columns, but the gap stays empty until the next Draw fills it. | Removes the main deadlock-break verb. Planning Clears matters more than sliding. |
| 2 | **The Drought** | The deck starts with 20 cards (five Draws) after the opening four rows. Remaining cards are set aside and return after the Blind. | Fewer chances to rebuild the bottom row. Combo Streaks become the score engine. |
| 3 | **The Monochrome** | One color is debuffed (red or black, rolled at Deal). A debuffed card may still be Cleared when the usual same-suit support exists. That Clear scores **0 Chips**, awards **no Combo increment**, and fires no scoring Relic hooks. The card still leaves the board, can open a column, and can be Moved. The live color scores normally. | Suit reading stays. Debuffed cards remain a board resource instead of a hard legality lock that deadlocks the four-column row. Same-color Relics spike or brick. |
| 4 | **The Pillar** | One column (rolled) cannot be Cleared. Cards there can still support Clears in other columns and can be Moved if a gap exists. | Creates a permanent support column. Opening the other three columns is the puzzle. |
| 5 | **The Taxman** | Every Draw costs $1. If Gold is 0, the Draw still happens and Gold stays 0, but the unused-draw Cash Out bonus is halved. | Economy pressure on a verb the Classic game treats as free. |
| 6 | **The Court Ban** | Jacks, Queens, and Kings cannot be Cleared. They still support lower cards of their suit. | Face-card builds stall; pip cards become the score line. |
| 7 | **The High Deal** | The Blind opens with six rows (24 cards) instead of four. Deck holds 28 cards (seven Draws). | Taller stacks, more buried cards, more Move decisions. Matches the current board’s vertical scroll (`App.tsx` board height 500). |
| 8 | **The Closed Draw** | A Draw still takes up to four cards from the deck, one intended for each column. If a column’s top cell is open, that column’s drawn card is **returned to the bottom of the deck** in draw order and the gap stays open. Columns with a visible top card receive their card as usual: fill the topmost hidden cell, otherwise land on the new bottom row. `openColumns` is **not** cleared. Deck size may stop being a multiple of 4 for the rest of this Blind. | Breaks the Classic rule that drawing fills every gap and resets `openColumns`. Gaps persist as a resource and a hazard. Cards meant for empty columns stay in the deck instead of vanishing or stacking onto another column. |
| 9 | **The Mirror** | A Clear is legal only when the supporting higher same-suit card sits in an **adjacent** column. Column 0 may be supported only by column 1. Column 3 may be supported only by column 2. Columns 1 and 2 may be supported by either neighbor. A higher same-suit card two or three columns away does not count. | Spatial reading of the four-column row. Edge columns are weaker. The Mirror name refers to neighboring columns reflecting support across the shared edge. |
| 10 | **The Ace Ceiling** | While an Ace occupies a bottom-row cell, no card of that Ace’s suit may be Cleared. Moving the Ace off the bottom row (or covering it with a Draw) lifts the ceiling. | Turns the four Aces from inert trophies into active blockers. Ace Hunter builds must play around them. |

Boss Target Scores already sit at 2× Small. The twist is the real difficulty. Relics that break rules (Same-Color Clearing, Ace Clears) are legal answers unless a Boss text explicitly forbids them. **The Court Ban** still blocks Clears of faces. **The Monochrome** still applies to rule-breaking Clears of the debuffed color: those Clears are legal when support exists, and they score 0.

### 2.7 Deadlock and fail

Classic Mode can deadlock with cards left; the solver deal guarantees a line existed, and **Show winning path** is the recovery.

Run Mode expects deadlocks. Recovery tools, in order:

1. Move into an open column.
2. Draw, if the deck has cards.
3. Play a Consumable.
4. Cash Out, if the Target Score is already met.
5. If the deck is empty, no Clear is legal, **no Move is legal**, and the Target Score is unmet: the Blind fails and the Run ends.

There is no row-height fail state in this design. The earlier Sanctum “Taller Table” idea is retired; board height is a Boss and UX concern, not a life total.

### 2.8 Seed and Daily

Every Run stores a 32-bit seed. Deal shuffles, shop offers, Boss order, Lucky triggers, and Glass breaks consume a single seeded PRNG (mulberry32, matching the existing test helper in `Game.test.ts`). Daily Run seed is `YYYYMMDD` in UTC, computed in the client, so every player on that date sees the same shops and Bosses without a server. Personal Daily bests live in `localStorage`. A global Daily leaderboard is out of scope until an optional backend exists.

---

## 3. Scoring Engine

### 3.1 Formula

Each scoring Clear produces:

```
ClearScore = floor( ClearChips × ClearMult × ClearXMult )
```

Blind score is the sum of every `ClearScore` in that Blind, plus end-of-Blind score bonuses (§3.5, §3.6).

```
ClearChips  = RankChips(card) + EnhancementChips + RelicChips + BoardChips
ClearMult   = 1 + ComboMult + EnhancementMult + RelicAddMult
ClearXMult  = product of all xMult triggers on this Clear (default 1)
```

`ClearMult` is additive. `ClearXMult` is multiplicative. Relics that say “×1.5 Mult” multiply `ClearXMult`. Relics that say “+3 Mult” add to `ClearMult`.

Live HUD shows running Blind score, Target Score, current Combo, and a preview of the next Clear’s Chips × Mult when a legal Clear is hovered or focused.

### 3.2 Rank Chip values

Aces are included for rule-breaking Clears and for Ace-related Relics. Under standard rules they are never Cleared.

| Rank | `CardVal` | Rank Chips |
| --- | --- | ---: |
| 2 | `'2'` | 2 |
| 3 | `'3'` | 3 |
| 4 | `'4'` | 4 |
| 5 | `'5'` | 5 |
| 6 | `'6'` | 6 |
| 7 | `'7'` | 7 |
| 8 | `'8'` | 8 |
| 9 | `'9'` | 9 |
| 10 | `'10'` | 10 |
| Jack | `'11'` | 10 |
| Queen | `'12'` | 10 |
| King | `'13'` | 10 |
| Ace | `'14'` | 11 |

Face cards matching 10 Chips keeps pip cards competitive and lets Face Card Relics supply the Mult.

### 3.3 Combo Streak

A **Combo Streak** is a chain of Clears with no Draw between them. Moves do **not** break the streak: sliding a card is setup, not a reset.

| Event | Combo |
| --- | --- |
| Blind starts | 0 |
| Clear | Combo += 1 |
| Monochrome debuffed Clear | unchanged (0 Chips, no Combo increment) |
| Move | unchanged |
| Draw | Combo = 0 |
| Consumable that is not a Clear | unchanged, unless the card text says otherwise |

```
ComboMult = max(0, Combo - 1)
```

The first Clear of a streak scores at Mult 1. The second scores at Mult 2. The fifth scores at Mult 5. Drawing cashes the streak out and starts over.

**BoardChips on a Clear:**

| Trigger | BoardChips |
| --- | ---: |
| This Clear opens a column (`openColumns` grows) | +15 |
| This Clear opens a second simultaneous column | +25 instead of +15 |
| This Clear opens a third simultaneous column | +40 instead of +15 |

Simultaneous means `openColumns.length` after the Clear, matching the Classic achievement “Simultaneously Cleared Columns” (max 3, because at least one column must still hold a support card).

### 3.4 Enhancement contributions (summary)

Full rules live in §5.3. Scoring-relevant defaults:

| Enhancement | On Clear |
| --- | --- |
| Gold | +0 score; +$1 Gold when Cleared |
| Glass | ×2 ClearXMult; 1-in-4 chance the card is destroyed from the run deck after scoring |
| Steel | If this Steel card is still on the board, unmoved, when **another** card is Cleared: +20 Chips to that Clear (once per Steel card per Clear) |
| Wild | Card counts as every suit for Clear support and for suit Relics |
| Lucky | 1-in-5: +20 Chips; 1-in-15: +$2; both can hit |

### 3.5 Pure Clear bonus

A **Pure Clear** is the Classic win shape: deck empty, one row, four Aces (`hasWon`).

On Pure Clear, after the last scoring Clear:

```
PureClearScore = floor( 150 × current ClearMult × current ClearXMult )
```

`current` Mult/XMult uses Combo at the moment of the last Clear, plus Relics that trigger on Pure Clear (Ace Hunter line). Gold: +$4 (§4.1).

Pure Clear is optional. A player can Cash Out at 600 / 600 with twenty cards still buried and still pass the Blind.

### 3.6 End-of-deck resolution, early-clear bonus, and Overscore

When the deck hits 0, the HUD switches to **Last Chance**: remaining legal Clears and Moves are the only actions left. When no legal Clear remains **and** no legal Move remains, Resolution runs.

**Early-clear bonus** (score, not Gold): if the player Cashes Out with the Target Score met and at least one Draw still unused:

```
EarlyClearScore = 25 × unusedDraws
unusedDraws = floor(deck.length / 4)
```

This rewards efficient lines that beat the Blind without emptying the deck. Gold for unused Draws is separate (§4.1).

If the deck is empty and the Target Score is met, EarlyClearScore is 0; Pure Clear may still apply.

**Overscore Bonus** (Gold): paid at Cash Out or successful Resolution when Blind score exceeds the Target Score:

```
OverscoreGold = min( 8, floor( (BlindScore - TargetScore) / 100 ) )
```

Cashing out the moment the Target is met keeps unused-Draw Gold and the early-clear score bonus. Pushing a hot Combo Streak risks a later deadlock, spends those leftover Draws, and converts surplus score into Overscore Gold (every 100 points over Target pays $1, cap $8). A player who beats Ante 1 Small (300) and rides the median ~850 line earns Overscore $5, which can outweigh the unused-Draw Gold they gave up. That is the cash-out versus push tension.

### 3.7 Undo rules

**Classic Mode** keeps today’s behavior:

- One-step undo via `undoGame`.
- Snapshot includes `board`, `deck`, `openColumns`, `cleared`.
- After undoing a Draw, the same row is replayed only if those cards are still in the deck (`addRowToGame` membership check).
- Undo is cleared on win so achievements cannot tick twice.

**Run Mode:**

| Rule | Value |
| --- | --- |
| Undos per Blind | 3 on White Stake; reduced by higher Stakes (§6.2) |
| What undo restores | Board, deck, open columns, Combo, Blind score, Gold earned this Blind, Relic counters, Consumable uses this Blind |
| Draw undo | Allowed; costs one undo; replays the same four cards (seeded deck order is stable) |
| After Cash Out or failed Resolution | Undo disabled |
| Shop | No undo of purchases; sell is the recovery |

Run undo exists because Aces Up is a planning puzzle. Three undos keep mis-taps from ending a phone session without turning the Blind into Classic’s free rewind.

### 3.8 Scoring order of operations

For a single Clear, resolve in this order so Relic text stays deterministic:

1. Legality (`canRemove`, plus Boss / Relic rule breaks). Monochrome debuffed cards remain legal when suit support exists.
2. Increment Combo, unless this is a Monochrome debuffed Clear.
3. Collect RankChips + EnhancementChips + BoardChips. A Monochrome debuffed Clear sets ClearChips, ClearMult, and ClearScore to 0 and skips scoring Relic hooks.
4. Fire Relic `onClear` hooks left to right in Relic slot order (Chips, then +Mult, then ×Mult).
5. Apply Glass ×2 if the Cleared card is Glass.
6. Compute `ClearScore`, add to Blind score.
7. Apply Gold-on-Clear (Gold enhancement, economy Relics).
8. Glass destroy roll; remove from run deck if destroyed.
9. Update `openColumns` / hide card / drop empty rows (Classic board mutation).
10. Check Pure Clear / Last Chance.

Shop Relics trigger in slot order. Reordering Relics is a Milestone 2 feature (drag on desktop, long-press reorder on mobile).

### 3.9 Classic Mode scoring

Classic Mode does not show Chips, Mult, or Target Score. `cleared` remains the Classic counter. Achievements continue to read `cleared`, `openColumns`, `board`, and `deck`.

---

## 4. Economy & Shop

### 4.1 Gold rewards (Cash Out)

| Source | Gold |
| --- | ---: |
| Small Blind clear | $3 |
| Big Blind clear | $4 |
| Boss Blind clear | $5 |
| Unused Draws | $1 per unused Draw (`floor(deck.length / 4)`), max $9 |
| Interest | $1 per $5 held at Cash Out, max $5 (so $25+ held pays $5) |
| Pure Clear | +$4 |
| Early Cash Out with ≥ 4 unused Draws | +$1 extra (on top of unused-Draw Gold) |
| Overscore Bonus | $1 per 100 points over Target Score, max $8 (§3.6) |
| Gold enhancement Cleared | +$1 each, paid immediately during Play |
| Relic payouts | As printed on the Relic |

Interest uses Gold **after** Blind rewards and unused-Draw Gold are added, matching the Balatro timing players already know. Gold spent in the previous Shop is already gone.

Failed Blinds pay nothing. The Run ends.

### 4.2 Starting Gold

| Source | Gold |
| --- | ---: |
| Standard start | $4 |
| Crimson Deck | $8 |
| Other Starter Decks | $4 unless printed otherwise |

Starting $4 plus the Small Blind $3 is enough to buy a Common Relic in Shop 1. Skip Tags, including Purse, arrive in Milestone 2.

### 4.3 Shop layout

The Shop is a full-screen Chakra layout over the table. Four columns of the board stay visible as a dimmed backdrop so the player never loses the fantasy of the table.

| Slot | Count | Contents |
| --- | ---: | --- |
| Relic | 2 | Random Relics, rarity-weighted |
| Consumable | 2 | Random Tactical Consumables |
| Pack / Voucher | 1 | Alternates: Deck Mod pack or a voucher |
| Owned Relics | 5 | Player inventory (see slots below) |
| Owned Consumables | 2 | Player inventory |

**Inventory caps (base):**

- Relic slots: 5
- Consumable slots: 2

Vouchers can raise these (§4.6).

**Rarity weights** for a Relic slot: Common 70%, Uncommon 25%, Rare 5%. Legendary Relics appear only from the **Legend Pack** or a Rare roll that upgrades (1-in-20 when a Rare is rolled, Ante 4+).

A Relic already owned is not offered again in the same Run.

### 4.4 Prices

| Item | Buy price |
| --- | ---: |
| Common Relic | $5 |
| Uncommon Relic | $7 |
| Rare Relic | $9 |
| Legendary Relic | $12 |
| Consumable | $3 |
| Deck Mod pack | $4 |
| Voucher | $10 |

**Sell value:** `floor(buyPrice / 2)`, minimum $1. Selling a Relic frees its slot immediately.

### 4.5 Reroll

**Shop 1** (the first Shop of the Run, after Ante 1 Small):

```
RerollCost = 3 + rerollsThisShop
```

First reroll $3, second $4, and so on. After a Small Blind the player often holds about $7 before unused-Draw Gold; a $3–$4 first reroll is affordable without skipping the Common Relic buy.

**Every later Shop:**

```
RerollCost = 5 + rerollsThisShop
```

First reroll $5, second $6, and so on. Reroll refreshes Relic, Consumable, and Pack/Voucher slots. It does not refresh sold-out owned inventory. Reroll count resets every Shop.

### 4.6 Vouchers (permanent for the Run)

| Voucher | Effect |
| --- | --- |
| **Extra Pocket** | +1 Relic slot (5 → 6) |
| **Satchel** | +1 Consumable slot (2 → 3) |
| **Haggle** | Shop prices −$1 (minimum $1) |
| **Overstock** | Relic shop slots 2 → 3 |
| **Seed Money** | Interest cap $5 → $8 |
| **Clearance** | Later Shops start reroll at $3 instead of $5. Shop 1 already starts at $3. |

Each voucher appears at most once per Run.

### 4.7 Deck Mod packs

A pack offers three cards or operations; the player picks one.

| Pack | Pick 1 of 3 |
| --- | --- |
| **Enhancement Pack** | Apply Gold, Glass, Steel, Wild, or Lucky to a chosen card in the run deck |
| **Suit Pack** | Transform a chosen card’s suit |
| **Rank Pack** | Transform a chosen card’s rank (Aces stay Aces unless the pack says Court: face ↔ face) |
| **Trim Pack** | Remove a chosen card from the run deck |
| **Clone Pack** | Duplicate a chosen card (deck may exceed 52) |
| **Add Pack** | Add a generated card (rank/suit rolled) to the run deck |

Deck size limits: minimum 40, maximum 64. Classic’s 52-card invariant is a Classic rule only. Run Mode tests must allow sculpted sizes; Classic tests keep the 52-card checks.

### 4.8 Shop flow

1. Enter Shop with Cash Out Gold.
2. Buy, sell, reroll, open a pack.
3. Optional: reorder Relics (Milestone 2).
4. **Next Blind** leaves the Shop. Unspent Gold carries, subject to interest at the next Cash Out.

---

## 5. Buildcraft Catalog

Relics occupy the Balatro Joker role: passive modifiers with explicit trigger hooks. Names below are original to Impossible.

Trigger hooks used by the engine (§8):

`onBlindStart`, `onClear`, `onMove`, `onDraw`, `onColumnOpen`, `onComboBreak`, `onCashOut`, `onShopEnter`, `onPureClear`, `passive` (legality / rule change).

### 5.1 Relics (22)

#### Common (8)

| ID | Name | Cost | Hook | Effect | Archetype |
| --- | --- | ---: | --- | --- | --- |
| R01 | **Streak Counter** | $5 | `onClear` | +1 Mult for each Combo step above 1 (stacks with ComboMult: a Combo-4 Clear gets ComboMult +3 and this Relic’s +3). | Combo / Streak |
| R02 | **Opening Act** | $5 | `onClear` | If this Clear is Combo 1, +20 Chips. | Combo / Streak |
| R03 | **Spade Bias** | $5 | `onClear` | Cleared Spades give +8 Chips. | Suit Mastery |
| R04 | **Heart Bias** | $5 | `onClear` | Cleared Hearts give +8 Chips. | Suit Mastery |
| R05 | **Gap Filler** | $5 | `onColumnOpen` | +$1 when a column opens. | Open Column / Economy |
| R06 | **Court Cards** | $5 | `onClear` | Cleared J/Q/K give +6 Mult. | Face Cards |
| R07 | **Pip Line** | $5 | `onClear` | Cleared 2–10 give +4 Chips. | Face Cards (inverse) |
| R08 | **Spare Change** | $5 | `onCashOut` | +$2 if Gold after Cash Out rewards is below $10. | Economy |

#### Uncommon (7)

| ID | Name | Cost | Hook | Effect | Archetype |
| --- | --- | ---: | --- | --- | --- |
| R09 | **Chain Lightning** | $7 | `onClear` | If Combo ≥ 4, ×1.5 XMult on that Clear. | Combo / Streak |
| R10 | **Suit Choir** | $7 | `onClear` | If the four bottom-row visible cards include at least three of one suit, +6 Mult. | Suit Mastery |
| R11 | **Open Table** | $7 | `onClear` | +10 Chips per currently open column (after this Clear resolves). | Open Column |
| R12 | **Royal Support** | $7 | `onClear` | If the supporting higher card is J/Q/K, +5 Mult. | Face Cards |
| R13 | **Ace Watch** | $7 | `onClear` | +15 Chips for each Ace currently on the bottom row. | Ace Hunter |
| R14 | **Interest Scheme** | $7 | `onCashOut` | Interest cap +$3 this Cash Out. | Economy |
| R15 | **Colorblind** | $7 | `passive` | Clears may use a higher card of the **same color** (red/red or black/black), not only the same suit. Rank and Ace rules still apply. | Rule-Breaker |

#### Rare (5)

| ID | Name | Cost | Hook | Effect | Archetype |
| --- | --- | ---: | --- | --- | --- |
| R16 | **Perpetual Motion** | $9 | `onDraw` | Drawing reduces Combo by 1 instead of resetting to 0 (minimum 0). | Combo / Streak |
| R17 | **Four Houses** | $9 | `onClear` | If this Blind has Cleared at least one card of every suit, ×2 XMult on subsequent Clears this Blind. | Suit Mastery |
| R18 | **Vacuum** | $9 | `onColumnOpen` | When a column opens, immediately score a free +40 Chips × current Mult (no Combo increment). | Open Column |
| R19 | **Ace Eater** | $9 | `passive` + `onClear` | Aces may be Cleared using the normal higher-same-suit rule. Cleared Aces give +11 Chips and ×2 XMult. Pure Clear still requires four Aces remaining, so this Relic trades the Pure Clear jackpot for Ace score. | Ace Hunter / Rule-Breaker |
| R20 | **Glass Cannon** | $9 | `onClear` | ×1.75 XMult on every Clear. After each Boss Blind, destroy a random Relic you own (not Glass Cannon, unless it is the last Relic). | Rule-Breaker / risk |

#### Legendary (2)

| ID | Name | Cost | Hook | Effect | Archetype |
| --- | --- | ---: | --- | --- | --- |
| R21 | **The Fourth Ace** | $12 | `onPureClear` + `passive` | Pure Clear score bonus ×3. Once per Blind, the first Ace that would be stuck on the bottom row may be Moved even if The Lock is active. | Ace Hunter |
| R22 | **House Rules** | $12 | `passive` | Same-color Clears are legal (as Colorblind). In addition, a Clear is legal if a higher card of the same suit is visible **anywhere in the supporting column**, not only on the bottom row. Combo and Boss restrictions still apply. | Rule-Breaker |

**Build notes**

- Combo / Streak wants few Draws and Relics R01, R09, R16.
- Suit Mastery wants deck sculpting toward one or two suits plus R03/R04/R10/R17.
- Open Column wants aggressive top-row Clears and R05/R11/R18.
- Face Cards wants Court-heavy decks and R06/R12; **The Court Ban** is the hard counter. R06 at +6 Mult is the Face payoff now that R07 is +4 Chips rather than +12.
- Ace Hunter wants Aces on the bottom row (R13) or Ace Clears (R19), with R21 as the Pure Clear payoff.
- Economy wants Gold enhancements, R08/R14, and interest.
- Rule-Breakers (R15, R19, R22) rewrite `canRemove`. Bosses that mention suit, color, or adjacency still apply on top of the rewritten rule unless the Boss text says otherwise.

### 5.2 Tactical Consumables (8)

Consumables are single-use, held up to the slot cap, and playable only during a Blind (not in the Shop, except selling). Using one does not break Combo unless the text says it Draws.

| ID | Name | Cost | Effect |
| --- | --- | ---: | --- |
| C01 | **Swap** | $3 | Swap two bottom-row visible cards in different columns. Combo unchanged. |
| C02 | **Force-Clear** | $3 | Clear one bottom-row non-Ace card, ignoring suit support. Scores normally (Chips × Mult). Combo increments. |
| C03 | **Nuke** | $3 | Clear every currently legal card on the bottom row, left to right. Each Clear scores and increments Combo. Stops if a Boss rule makes a card illegal. |
| C04 | **Peek** | $3 | Reveal the next Draw (up to four cards) in column order. Does not change the deck. |
| C05 | **Promote** | $3 | Increase one visible card’s rank by 1 (King → Ace). Ace cannot be Promoted. The card keeps suit and enhancements. |
| C06 | **Clone** | $3 | Copy one visible card onto the top of the deck (it will appear in a future Draw). The run deck gains that copy for this Blind only; it is removed at Cash Out unless a Clone Pack later makes a permanent copy. |
| C07 | **Rewind Draw** | $3 | Undo the last Draw without spending a Run undo charge. Combo returns to its pre-Draw value. Once per Blind. |
| C08 | **Keystone** | $3 | Choose one column. The next Clear in that column ignores Boss legality restrictions (Lock still blocks Moves). |

**Design intent:** Swap, Force-Clear, Nuke, and Keystone break deadlocks. Peek and Promote reward planning. Clone is a greed tool. Rewind Draw protects Combo Streaks.

Consumables cannot target hidden cards. They cannot create a fifth column.

### 5.3 Card enhancements

Enhancements persist on that physical card for the rest of the Run. A card has at most one enhancement.

| Enhancement | Visual | Rules |
| --- | --- | --- |
| **Gold** | Gold pip | When Cleared, +$1 immediately. |
| **Glass** | Pale / translucent face | ×2 XMult when Cleared. After scoring, 1-in-4 chance to destroy the card from the run deck. Destroyed cards skip the rest of the Run, including future Blinds. |
| **Steel** | Cool metallic border | While this card sits on the board, each Clear of a **different** card gains +20 Chips. Moving or Drawing the Steel card does not remove the enhancement. A hidden Steel card (already Cleared this Blind) no longer contributes. |
| **Wild** | Split suit glyph | Counts as all four suits for support checks and Suit Mastery Relics. Rank is unchanged. |
| **Lucky** | Green spark | On Clear: 1-in-5 +20 Chips; independent 1-in-15 +$2. |

Enhancements apply in Classic Mode only if a future “Classic Lab” is requested. The first three milestones keep enhancements in Run Mode so Classic `sameCard` identity (`suite` + `val`) stays valid. Run Mode card identity adds a unique `id` because Clone and Add Packs can duplicate ranks and suits.

### 5.4 Deck sculpting operations

| Operation | When | Effect |
| --- | --- | --- |
| Add | Add Pack | Deck size +1, max 64 |
| Duplicate | Clone Pack | Permanent copy with a new `id`, max 64 |
| Trim / Remove | Trim Pack | Deck size −1, min 40 |
| Suit transform | Suit Pack | Change `suite` |
| Rank transform | Rank Pack | Change `val` within 2–King, or face-only if specified |
| Enhance | Enhancement Pack | Apply one enhancement |

Sculpting never edits Classic Mode’s deal generator. `SOLVABLE_DECKS` stays a 52-card Classic corpus.

---

## 6. Meta-Progression & Replayability

### 6.1 Starter Decks (6)

Unlocked in order. Standard is available immediately.

| Deck | Unlock | Starting twist |
| --- | --- | --- |
| **Standard** | Default | 52-card, $4, 5 Relic slots |
| **Crimson** | Win a Run on Standard | Start with $8. Hearts and Diamonds are Gold-enhanced at random on 4 cards. |
| **Onyx** | Reach Ante 4 | +1 Relic slot (6). −1 Consumable slot (1). |
| **Checkered** | Clear a Boss with a Suit Mastery Relic | Only Spades and Hearts; each rank appears twice per suit (still 52 cards). |
| **Court** | Clear 50 Face cards across Runs | All 2–5 removed; extra Jacks/Queens/Kings added to keep 52 cards. |
| **Skeleton** | Pure Clear 3 times in Runs | All face cards removed; extra 2–6 added to keep 52 cards. |

Each deck has its own best Ante and best score in the Codex.

### 6.2 Difficulty Stakes

Stakes stack. Playing Gold Stake includes every modifier below it.

| Stake | Unlock | Modifier |
| --- | --- | --- |
| **White** | Default | Base Target Scores, 3 undos per Blind |
| **Red** | Win White | Target Scores ×1.2 |
| **Green** | Win Red | Small Blind pays $2 instead of $3 |
| **Black** | Win Green | 2 undos per Blind |
| **Blue** | Win Black | Shop prices +$1 |
| **Purple** | Win Blue | Target Scores ×1.4 (replaces Red’s ×1.2) |
| **Orange** | Win Purple | Boss catalog may repeat within a Run; one extra Boss twist is **not** added — instead, Big Blind Target Score uses the Boss multiplier (2.0 × Small) |
| **Gold** | Win Orange | 1 undo per Blind; interest cap $3 |

Daily Runs use White Stake unless the player opts into a higher unlocked Stake.

### 6.3 Relic Codex / Collection

The Codex lists every Relic, Consumable, Enhancement, Boss, Starter Deck, and Stake.

- Undiscovered Relics show silhouette + rarity.
- Discovery happens the first time the item is offered in a Shop, even if not purchased.
- Each entry stores times purchased, times held at Run win, and best score while held.

Classic achievements remain a separate table so current `localStorage` data stays valid.

### 6.4 Run History & Stats

Per profile:

- Runs started / won / lost
- Best Ante, best Blind score, best Run score (sum of Blind scores)
- Pure Clears
- Favorite Relic (most held at Cash Out)
- Per-deck and per-Stake bests
- Last 20 Runs: seed, deck, Stake, Ante reached, score, Relics at end, win/loss

In-progress Runs save locally after every action so a refresh resumes the Blind. All of this data stays on the device that played the Run.

### 6.5 Persistence path

GitHub Pages serves a static CRA build. There is no application server today. Every core milestone therefore reads and writes `localStorage` only, the same pattern `AchievementsModal.tsx` already uses: JSON blob, try/catch on parse, write on change.

| Key | Contents |
| --- | --- |
| `achievements` | Existing Classic stats (unchanged) |
| `impossible.run.profile` | Unlocks, Codex, stats, settings, Stakes, Starter Decks |
| `impossible.run.current` | In-progress Run snapshot |
| `impossible.run.history` | Last 20 Run summaries |
| `impossible.run.daily` | Personal Daily bests keyed by UTC date |

This covers Run Mode, Meta-Progression, Codex, Run History, Stakes, and Daily personal bests on `https://thaidakar.github.io/impossible`. Clearing site data resets progress. Progress does not follow the player to another browser or device.

**Optional future upgrade — Cloudflare Pages Functions + D1**

Cloudflare Pages and D1 are not set up. They are not required for Milestones 1–3. If cross-device sync or a global leaderboard is ever wanted, a later project could:

- Host the static build on Cloudflare Pages (or keep GitHub Pages and call a separate API)
- Add D1 (`impossible-db`, binding `DB`) for profiles, runs, and daily scores
- Expose `functions/api/` endpoints for `profile`, `runs/complete`, `daily`, and `leaderboard`
- Keep `localStorage` as the offline source of truth when `/api` is unreachable
- Recompute Daily scores from a compact action log before writing global rows

Until that upgrade is explicitly scheduled, the client must not depend on `/api`, Wrangler, or D1. Classic achievements stay local.

---

## 7. Game Feel (“Juice”) & Mobile/Desktop UX

### 7.1 Current feel to preserve

- Cards scale to 0.97 on press (`App.css` `.card:active`).
- Stacked rows overlap with `margin-top: -70px`.
- Hearts and Diamonds use `rgb(219, 20, 36)` (`.suite-r`).
- Top-row Aces use a gold border (`.golden`).
- Empty top-row gaps use a dotted border (`.empty`).
- The deal control is the red pushable button.
- Win confetti draws suit glyphs (`Confetti.tsx`).
- Color mode lives in the hamburger menu.
- Viewport is locked (`user-scalable=no`); tap highlight is off. The game is already a phone-first table.

Framer Motion 6.5.1 is already in `package.json` and unused by the current board. Run Mode should use it rather than adding a second animation library.

### 7.2 Board juice

| Event | Feedback |
| --- | --- |
| Legal Clear hover / focus | Card lifts 4px; supporting card outlines |
| Clear | Card flips to hidden; Chip and Mult popups rise from the cell (`+8 × 3`) |
| Combo increment | Combo meter ticks; at Combo ≥ 4 the meter pulses |
| Column open | Dotted gap flashes; `+15` BoardChips popup |
| Relic trigger | Relic slot bounces in slot order; a short label (`Streak Counter +3 Mult`) |
| Draw | Four cards deal in column order, 40 ms stagger |
| Move | Card slides into the open gap |
| Target Score reached | Score bar fills; **Cash Out** becomes the primary button |
| Boss Deal | Full-width banner with Boss name and one-sentence twist, 1.6 s, skippable on tap |
| Pure Clear | Existing suit confetti, plus gold Ace borders |
| Blind fail | Score bar shakes; Run summary |

Popups must not cover the bottom row. They spawn above the cleared card and fade in 500 ms.

### 7.3 HUD layout

**Desktop (≥ 768 px)**

- Left rail: Relics (vertical).
- Center: 4-column board, score, Target, Combo, Gold, deck count.
- Right rail: Consumables, Boss reminder, Cash Out.
- Shop replaces the rails; board stays dimmed in the center.

**Mobile (< 768 px)**

- Top bar: score / Target, Gold, Combo.
- Board: keep `SimpleGrid columns={4}` and current card widths `[85, 90, 100]`.
- Relics: horizontal strip under the top bar, 5 icons, tap for tooltip.
- Consumables: two large buttons above the deal button.
- Deal / Cash Out: full-width pushable button, same control the player already uses.
- Boss banner: full width, large type, one sentence.

Thumb reach: Clear and Move stay on the cards. Draw stays on the bottom button. Undo sits in the top bar, matching today’s layout in `App.tsx`.

### 7.4 Input

| Input | Classic | Run |
| --- | --- | --- |
| Tap / click card | Clear if legal, else Move if a column is open | Same |
| Right-click / long-press | Force Move | Same |
| Space | Draw | Draw |
| R | New Classic deal | Opens abandon confirm |
| Undo button | One-step undo | Spends a Run undo |
| Drag Relic | n/a | Reorder (Milestone 2) |

Solution replay remains Classic-only. Space during replay stays ignored, matching current `App.tsx`.

### 7.5 Accessibility and readability

- Suit is shown by glyph and by color, never by color alone.
- Relic tooltips include the exact numbers from §5.
- Boss rules stay visible as a one-line reminder under the Target Score.
- Reduced-motion setting skips deal stagger and banner animation; score still updates.
- Color mode continues to work; Glass and Steel borders need a dark-mode variant.

### 7.6 Tutorial updates

Classic tutorial copy in `TutorialModal.tsx` stays. Run Mode adds a short first-run overlay:

1. Clear to score Chips × Mult.
2. Chain Clears without Drawing to raise Combo.
3. Beat the Target Score, then Cash Out or keep playing for Gold and Pure Clear.
4. Spend Gold in the Shop.

---

## 8. Technical Architecture & Phased Implementation Roadmap

### 8.1 Separation of Classic and Run

Classic Mode keeps calling the pure functions in `src/Logic/Game.ts`. Those functions stay free of score, Gold, Relics, and RNG seeds. Existing tests in `Game.test.ts` and `GameSolver.test.ts` remain the Classic contract.

Run Mode lives beside Classic:

```
src/Logic/
  Deck.ts                 # extend Card with optional id + enhancement in Run only
  Game.ts                 # Classic engine (unchanged contract)
  GameSolver.ts           # Classic solver
  Run/
    Rng.ts                # mulberry32 seeded PRNG
    RunState.ts           # RunState, BlindState, inventory
    BoardAdapter.ts       # maps Run deck cards onto GameState board ops
    Rules.ts              # canRemove variants: Boss + Relic rule breaks
    Scoring.ts            # Chips × Mult × XMult, Combo, Pure Clear
    Relics.ts             # catalog + trigger dispatch
    Consumables.ts
    Shop.ts
    Blinds.ts             # Target Scores, Boss application
    Meta.ts               # unlocks, Codex, localStorage
    Run.test.ts
    Scoring.test.ts
    Shop.test.ts
    Relics.test.ts
```

`BoardAdapter` should reuse `drawRow`, `canClick`, `handleMoveUp`, and row filtering from `Game.ts` wherever the Boss does not change those rules. Where a Boss changes Draw fill (**The Closed Draw**) or Move legality (**The Lock**), Run rules wrap the Classic function and apply the twist after a shared legality check.

Card identity: Classic `sameCard` compares `suite` and `val`. Run cards need `id` because duplicates exist. Adapter code must not feed duplicate suit+val cards into Classic solver helpers.

### 8.2 Core TypeScript state

```ts
type GameMode = "classic" | "run" | "daily" | "endless";

interface RunCard extends Card {
  id: string;
  enhancement?: "gold" | "glass" | "steel" | "wild" | "lucky";
}

interface RelicInstance {
  defId: string;       // R01–R22
  slot: number;
  counters: Record<string, number>;
}

interface BlindState {
  ante: number;
  kind: "small" | "big" | "boss";
  bossId?: string;
  targetScore: number;
  score: number;
  combo: number;
  undosLeft: number;
  board: GameState;    // reuse Classic board fields
  cashOutReady: boolean;
}

interface RunState {
  seed: number;
  rngState: number;
  mode: GameMode;
  deckId: string;
  stake: string;
  ante: number;
  gold: number;
  runDeck: RunCard[];
  relics: RelicInstance[];
  consumables: string[];
  vouchers: string[];
  blind: BlindState;
  shop?: ShopState;
  history: RunAction[];
}
```

All Run transitions are pure: `(RunState, Action) => RunState`. React holds `RunState` the same way `App.tsx` holds `GameState` today. Animations read the previous and next state; they never own rules.

### 8.3 Rule and scoring pipeline

```
Action (clear/move/draw/consumable/undo/cashOut)
  → Rules.legal?
  → BoardAdapter mutate board
  → Scoring.apply (Combo, Chips, Mult, XMult)
  → Relics.dispatch(hook)
  → Gold ticks
  → Blind.resolve? (target met + cashOut, deadlock, pure clear)
```

Unit tests cover:

- Rank Chip table
- Combo reset on Draw, persistence on Move
- Column-open BoardChips, including simultaneous 2 and 3
- Pure Clear bonus
- Early-clear unused-Draw score
- Each Relic’s printed numbers
- Each Boss twist on a fixed board fixture
- Shop prices, reroll curve, sell value, slot caps
- Undo restoring score and Combo
- Seed stability: same seed, same first shop and first deal
- Classic regression: full existing Jest suite stays green

### 8.4 UI architecture

- `App.tsx` becomes a mode router: Classic table vs Run shell.
- Classic table stays the current component tree (board, deal button, achievements, tutorial, solver replay).
- Run shell: HUD, board (shared card renderer), Relic strip, Shop, Cash Out, Boss banner.
- Shared card renderer keeps `displayName`, suit color, stacked overlap, and gold Ace border.
- Chakra modals for Codex, Run summary, and Stake select.

### 8.5 Client persistence (Milestones 1–3)

`src/Logic/Run/Meta.ts` owns `localStorage` reads and writes. The GitHub Pages build has no `functions/` directory and no D1 binding. Resume, unlocks, Codex, history, and Daily personal bests all work after a static deploy to `https://thaidakar.github.io/impossible`.

### 8.6 Optional future backend (not a core milestone)

If cross-device sync or global leaderboards are requested later, a separate upgrade could add:

```
functions/api/profile.ts
functions/api/daily.ts
functions/api/leaderboard.ts
functions/api/runs/complete.ts
schema.sql
wrangler.jsonc          # D1 binding DB → impossible-db
```

That work would sit on top of the client-side `localStorage` profile. It is not part of Milestones 1–3, and GitHub Pages remains a valid host for the full game without it.

### 8.7 Milestone 1 — Playable Run Loop + Shop vertical slice

**Goal:** A Run can be started, played, scored, shopped, and lost or won through Ante 2 on the Standard Deck.

Deliver:

- Title choice: Classic | Run
- Antes 1–2, Small / Big / Boss. Ante 1 Boss pool: Lock, Drought. Ante 2 Boss pool: Lock, Drought, Monochrome, Pillar
- Scoring: Rank Chips, Combo Streak, column-open bonus, Target Scores, Overscore Bonus
- Cash Out Gold: base, unused Draws, interest, Overscore
- Shop: 2 Relics, 2 Consumables, reroll, sell. Shop 1 first reroll $3
- Relics R01–R08 and Consumables C01–C04
- 3 undos per Blind
- No Skip Tags in Milestone 1
- Classic Mode untouched, solver intact
- Tests for scoring, shop, and Classic regression
- `localStorage` in-progress Run save, playable from the static GitHub Pages build

Exit criterion: a player can beat Ante 1 Small with no Relics; CI green; no backend required.

### 8.8 Milestone 2 — Deck Enhancements, Boss Blinds & Juice

**Goal:** Full 8-Ante Run with the complete Boss catalog, enhancements, and readable juice.

Deliver:

- Antes 1–8 + Endless entry
- All 10 Bosses, with Monochrome / Pillar still excluded from Ante 1
- Remaining Relics R09–R22, Consumables C05–C08
- Enhancements and Deck Mod packs
- Vouchers and Skip Tags (§2.5)
- Relic reorder
- Framer Motion deal / clear / popup / Relic bounce / Boss banner
- Mobile HUD pass on a 390 px-wide viewport
- Pure Clear and early-clear bonuses

Exit criterion: a full White Stake Run is playable start to Ante 8 on the static client; Boss fixtures covered by tests.

### 8.9 Milestone 3 — Meta-Progression, Stakes, Codex & Daily Runs

**Goal:** Reasons to start another Run, fully playable on GitHub Pages with `localStorage`.

Deliver:

- Six Starter Decks and eight Stakes
- Codex, unlocks, Run history, stats
- Daily Run with a client-computed UTC date seed and personal bests
- All meta state in `localStorage` (`impossible.run.profile`, `impossible.run.history`, `impossible.run.daily`)
- Classic achievements remain on their existing `achievements` key

Exit criterion: unlocks, Codex, and Run History persist across reloads on the static GitHub Pages build; Classic achievements remain intact; no Cloudflare, Wrangler, or D1 dependency.

### 8.10 Non-goals for these milestones

- Native apps
- Accounts / OAuth
- Changing Classic deal fairness or solver encoding
- Cloudflare Pages, Pages Functions, or D1 (optional future upgrade only)
- Global / cross-device leaderboards
- Replacing Chakra UI or Create React App
- Moving the live site off GitHub Pages

---

## 9. Open tuning questions

These numbers are the review baseline. Playtests after Milestone 1 should confirm or adjust them before Milestone 2 content lands.

1. Ante 1 Small at 300: the 3,000-deal greedy sample beat it 94.7% of the time. Confirm human no-Relic lines stay near that band, and that Ante 1 Boss at 600 (~69% greedy) still teaches Combo play.
2. ComboMult = Combo − 1: confirm late Antes still need Relic xMult rather than Combo alone.
3. Three undos on White Stake: confirm phone mis-taps are recoverable without making Bosses trivial.
4. Glass 1-in-4 destroy: confirm decks do not evaporate before Ante 6.
5. Interest max $5: confirm economy Relics matter without making Skip-for-Purse mandatory.
6. Deck min 40 / max 64: confirm Trim and Clone stay meaningful on a 4-column Draw of 4.

---

## Appendix A — Classic rules recap (from the live engine)

1. Classic Mode on `main` does **not** shuffle a fresh random 52-card deck for the player. `createSolvableDeal()` in `src/Logic/GameSolver.ts` picks one of sixteen solver-verified base decks in `src/Logic/SolvableDecks.ts`, then applies random suit and column permutations. That yields 9,216 distinct deals, each with a stored winning path in `src/Logic/SolvableSolutions.ts`.
2. Deal four rows of four from that ordered deck. 36 cards remain.
3. Only the bottom-most visible card of each column can be acted on.
4. Tap a card: if a higher card of the same suit is on another column’s bottom row, Clear it. Aces never Clear.
5. If the card cannot Clear and a column is open, the tap Moves it into the first open column. Right-click / long-press always tries to Move.
6. Clearing a top-row card opens that column. Drawing fills every open gap and adds a new bottom row as needed.
7. Win when the deck is empty and the only remaining cards are the four Aces.
8. If the deck is empty and the board is not won, **Show winning path** replays the stored solution for that deal.

Run Mode uses seeded random shuffles of the run deck. Classic Mode keeps the solver-verified permutation deals.

## Appendix B — Glossary

| Term | Meaning |
| --- | --- |
| Ante | One cycle of Small, Big, and Boss Blinds |
| Blind | One scored deal |
| Target Score | Score required to pass the Blind |
| Combo Streak | Consecutive Clears without a Draw |
| Pure Clear | Classic win shape during a Blind |
| Relic | Passive run modifier (Joker role) |
| Consumable | Single-use mid-Blind power |
| Stake | Difficulty ladder |
| Codex | Collection and discovery log |
| Cash Out | End a passed Blind and collect Gold |

## Appendix C — Document history

| Date | Change |
| --- | --- |
| 2027-01-01 | Initial studio design draft for Run Mode, grounded in v1.5.0 Classic sources |
| 2027-01-01 | Hosting corrected to GitHub Pages; core milestones specified as 100% client-side `localStorage`; Cloudflare Pages / D1 marked optional future upgrade |
| 2027-01-01 | Review pass: Monochrome 0-Chip Clears, Ante 1 Boss pool, Mirror / Closed Draw rules, consistent `roundTo50` table, random-deal score calibration, Pip Line / Court Cards / Overscore / Shop 1 reroll, Skip Tag milestone, Blind-end Moves, Classic solver deals in Appendix A |
