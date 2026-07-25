#!/usr/bin/env node
/**
 * Deterministic worker budgeter. No model, no network.
 *
 *   node budget.mjs <worker-class> [count=1] [--multiplier=1.0]
 *
 * Reads pricing.json (staleness-checked) + history.json (EWMA of observed
 * per-class token usage), prints: per-tier cost estimate, recommended tier,
 * budget ceiling, and a filled worker-contract block ready to paste into the
 * worker prompt. Exit 0 = fresh pricing; exit 3 = PRICING STALE (still prints
 * estimates — dispatch the Haiku scout per SKILL.md, then re-run).
 */

import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const pricing = JSON.parse(readFileSync(path.join(HERE, "pricing.json"), "utf8"))
const history = JSON.parse(readFileSync(path.join(HERE, "history.json"), "utf8"))

const [cls, countArg, ...rest] = process.argv.slice(2)
const count = Number(countArg) || 1
const multFlag = rest.find((a) => a.startsWith("--multiplier="))
const multiplier = multFlag ? Number(multFlag.split("=")[1]) : 1.0

if (!cls || !history.classes[cls]) {
  console.error(`usage: budget.mjs <class> [count] [--multiplier=x]`)
  console.error(`classes: ${Object.keys(history.classes).join(", ")}`)
  console.error(`(novel task? use the nearest class + a Haiku-scouted --multiplier)`)
  process.exit(2)
}

const entry = history.classes[cls]
const est = Math.round(entry.ewma_tokens * multiplier)
const ceiling = Math.round(est * 1.5)

// Typical split across agentic workers: roughly 60% input-side (context,
// files, tool results) / 40% output. Coarse but stable enough for tier
// comparison, which is the actual decision being made. Tune from your own
// observed usage if it drifts.
const IN_FRAC = 0.6

const staleDays = Math.floor(
  (Date.now() - new Date(pricing.as_of).getTime()) / 86400000,
)
const stale = staleDays > pricing.stale_after_days

const lines = []
lines.push(`worker-class: ${cls} — ${entry.desc}`)
lines.push(`count: ${count} · multiplier: ${multiplier} · est tokens/worker: ${est.toLocaleString()} · ceiling: ${ceiling.toLocaleString()}`)
lines.push(`pricing as_of ${pricing.as_of} (${staleDays}d old)${stale ? "  ⚠️ PRICING STALE — dispatch Haiku scout" : ""}`)
lines.push("")
lines.push("tier      $/worker   $/total    note")
for (const [tier, p] of Object.entries(pricing.tiers)) {
  const cost =
    (est * IN_FRAC * p.input_per_mtok + est * (1 - IN_FRAC) * p.output_per_mtok) / 1e6
  const mark =
    tier === entry.default_tier ? `◀ recommended${entry.tier_note ? ` (${entry.tier_note})` : ""}` : ""
  lines.push(
    `${tier.padEnd(8)}  $${cost.toFixed(2).padStart(7)}  $${(cost * count).toFixed(2).padStart(7)}   ${mark}`,
  )
}
lines.push("")
lines.push("── WORKER CONTRACT (paste into worker prompt) ──")
lines.push(`CONTRACT:`)
lines.push(`- Success metrics (self-report each in your final report):`)
lines.push(`  full suite ≥ baseline + your new tests, 0 failed; lint/typecheck/build clean;`)
lines.push(`  repo-specific gates green; every out-of-surface file flagged.`)
lines.push(`- Budget ceiling: ~${ceiling.toLocaleString()} tokens. If you project exceeding it,`)
lines.push(`  STOP at the current slice boundary, commit what is green, report.`)
lines.push(`- Escalate (stop + report) ONLY for: spec-vs-code contradiction; a decision`)
lines.push(`  crossing repo/system boundaries; anything security/tenancy-adjacent not in`)
lines.push(`  the spec; projected overrun >50%; the same gate failing twice for one root`)
lines.push(`  cause. Everything else: decide, and document the judgment call.`)

console.log(lines.join("\n"))
process.exit(stale ? 3 : 0)
