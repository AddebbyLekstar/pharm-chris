# Season proof — all six endings, under fixed seeds

`src/sim/seasonBot.ts` plays a complete 90-day season against the *real* economy and
the *real* compliance machinery (delivery crates, MAS scratch codes, Pharmacy Board
inspections, Agency raid), then reports what happened. `tests/season_bot.test.ts`
asserts the results below on every run.

Re-run:

```bash
npx vite-node scripts/season_report.ts     # prints the trace table
npx vitest run tests/season_bot.test.ts    # asserts it
```

## Results (current build)

| Policy | Seed | Strategy | Ending | Debt repaid | Cash at day 90 | Trust | Served | Tier | Staff | Inspections | Raid | MAS | Story beats |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| play well, service the debt | 19980812 | greedy | `STAYED_SOLVENT` | ₦4,280,000 (100 %) | ₦820,903 | 100 | 5,470 | 5 | 2 | 1 (pass) | ✅ | 18 | 7/7 |
| reinvest, leave ₦1.05M outstanding | 19980812 | greedy | `STAYED_BARELY` | ₦3,231,368 (75 %) | ₦1,072,214 | 100 | 5,588 | 5 | 2 | 1 (pass) | ✅ | 18 | 7/7 |
| clear it, then fly | 4242 | greedy | `LEFT_SHOP_TO_SADE` | ₦4,280,000 (100 %) | ₦490,802 | 100 | 5,300 | 5 | 2 | 1 (pass) | ✅ | 18 | 7/7 |
| fly with a balance | 4242 | greedy | `LEFT_SHOP_SOLD` | ₦3,187,288 (74 %) | ₦112,276 | 100 | 5,446 | 5 | 2 | 1 (pass) | ✅ | 18 | 7/7 |
| never invest, never pay | 99 | idle | `SEALED_DEBT` | ₦250,000 (6 %) | ₦0 | 0 | 0 | 1 | 0 | 1 (pass) | — | 0 | 7/7 |
| no pharmacist, shelf the fakes | 11 | casual | `SEALED_COMPLIANCE` | ₦4,200,000 (100 %) | ₦7,630,193 | 90 | 3,464 | 5 | 0 | **2 (2nd seals)** | ✅ | 15 | 6/7 (sealed day 75) |

The solvent runs' principal is ₦4,280,000, not the ₦4,200,000 they opened at: a run
that stalls the day-30 collector card eats his ₦80,000 interest on day 45. Repaying
*that* is what "100 %" means — the bot still clears the debt without touching cash
reserves. `tests/season_bot.test.ts` asserts `debtRepaid === originalDebt` and that the
bot reads the whole story spine (7 beats), because a proof of a season the player
cannot play proves nothing.

### After the archetypes (30 Nov)

Customers are now four people — student, mama, runner, aunty — instead of one anonymous
body, so the same 90 days yields more revenue per customer and about 12 % more served.
The greedy run's end-cash went ₦113,103 → ₦820,903 and every ending still resolves. Do
not read that as "tuned to be easier": sweeping the archetype value factors showed the
bot flips trajectories at a **5 % revenue change** (at ×0.95 the solvent run ends with
₦185k; at ×0.85 cash is ₦0 and nothing repays). The end-cash figure is a step function
of where the bot's licence purchases land, not a dial — the honest reading is "a greedy
bot still clears ₦4.28m with room to spare", and difficulty for a human player has to be
judged by playing, not by this column.

### After trading hours (same day, second mechanics change)

The bot now picks hours by policy (`auto`): greedy trades late once a cashier is hired,
casual stays standard, idle opens early. All six labels still resolve.

| Policy | Ending | Debt repaid | Cash at day 90 | Served |
|---|---|---|---|---|
| greedy * | `STAYED_SOLVENT` | ₦4,280,000 (100 %) | ₦1,093,888 | 5,536 |
| greedy, bank the rest | `STAYED_BARELY` | ₦3,231,368 (73 %) | ₦1,101,585 | 5,634 |
| greedy, clear then go | `LEFT_SHOP_TO_SADE` | ₦4,280,000 (100 %) | ₦859,752 | 5,510 |
| greedy, go with a balance | `LEFT_SHOP_SOLD` | ₦3,187,288 (72 %) | ₦977,880 | 5,628 |
| idle | `SEALED_DEBT` | ₦250,000 (6 %) | ₦0 | 0 |
| casual, no pharmacist | `SEALED_COMPLIANCE` | ₦4,200,000 (100 %) | ₦7,630,193 | 3,464 |

Two mechanics changes in one day moved the greedy end-cash ₦113k → ₦821k → ₦1.09M
without a dedicated tuning pass. That is the honest state of the economy: every ending
is still reachable and the debt still gets paid, but the margin has roughly decupled in
a day and nobody has played it. The next difficulty decision should be made from a
playtest, not from another bot column — see the sweep note above for why the column
cannot be tuned directly.



What each row actually exercises:

- **Debt arithmetic** — `debtRepaid === originalDebt − finalDebt` for every run; the
  day-end service pays `debtServiceShare × net` (player-controlled 0–100 % in the HUD),
  never more than the till holds.
- **Day 90 decision** — the season does *not* auto-resolve: `endDay()` past day 90 sets
  `needsEndingDecision` and waits for `chooseEnding('stay' | 'leave')`. The bot makes the
  same choice the player's modal does.
- **Inspection consequences** — a compliant shop passes on day 45 (fine ₦0, trust +5).
  A shop with no pharmacist on the premises and counterfeit stock on the shelf fails on
  day 45, then fails the day-75 follow-up: **two strikes → `applyInspection` seals the
  premises and resolves `SEALED_COMPLIANCE` immediately** (₦300,000 fine, −10 trust).
- **Agency raid** — 5 counterfeit temptations plus MAS checks on Dele's crates build the
  clue docket; at the day-70 window with ≥7 clues, `executeAgencyRaid()` fires, applies
  its ₦250,000 relief (debt first, then cash) and +15 trust. The safering bot reaches it.
- **MAS checks** — each delivery day resets the 3-check allowance (`beginTradingDay()`),
  the crate is scratched then verified; a duplicate/invalid response adds a clue instead
  of silently passing. 18 checks across the season, never exceeding the allowance.
- **Determinism** — same seed + policy ⇒ identical ending, debt, served count and day
  history (asserted).

## Why the bots differ

The policies are *play styles*, not cheats:

- `greedy` — stocks the cheapest item per bay, serves every customer, buys licences
  first, then upgrades, expansion, staff last. Reaches tier 5.
- `casual` — acts on roughly one frame in three, keeps a small cash buffer. Slower, and
  in the compliance run it also accepts Dele's crates.
- `idle` — never touches the floor; the shop earns nothing without staff.

`targetDebtRemaining` is the one explicit lever: a player who plans to fly out (or to
renegotiate) stops overpaying the debt once it is inside the band they intend to leave
outstanding. That is the `STAYED_BARELY` / `LEFT_SHOP_SOLD` trade — more cash in hand,
less debt cleared.

## Not proven here

- The arcade HUD's endgame modal is exercised by the same `chooseEnding` path but is not
  covered by an automated UI test (manual playtest only).
- No real-device session has run a full 90-day season; the bot compresses each shift to
  120 s of simulated time, so wall-clock pacing of a full season (≈3 h of active play
  plus offline) is a design target, not a measurement.
