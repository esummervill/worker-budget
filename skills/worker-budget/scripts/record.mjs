#!/usr/bin/env node
/**
 * Record a completed worker's actual token usage; EWMA-update the forecast.
 *
 *   node record.mjs <worker-class> <actual-tokens> <outcome: ok|escalated|failed>
 */
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FILE = path.join(HERE, "history.json")
const history = JSON.parse(readFileSync(FILE, "utf8"))

const [cls, tokensArg, outcome = "ok"] = process.argv.slice(2)
const tokens = Number(tokensArg)
if (!history.classes[cls] || !Number.isFinite(tokens) || tokens <= 0) {
  console.error(`usage: record.mjs <class> <actual-tokens> [ok|escalated|failed]`)
  console.error(`classes: ${Object.keys(history.classes).join(", ")}`)
  process.exit(2)
}

const ALPHA = 0.3
const entry = history.classes[cls]
entry.observed.push(tokens)
if (entry.observed.length > 20) entry.observed.shift()
entry.ewma_tokens = Math.round(ALPHA * tokens + (1 - ALPHA) * entry.ewma_tokens)
entry.last_outcome = outcome
entry.last_recorded = new Date().toISOString().slice(0, 10)

writeFileSync(FILE, `${JSON.stringify(history, null, 2)}\n`)
console.log(`${cls}: recorded ${tokens.toLocaleString()} (${outcome}) → new EWMA ${entry.ewma_tokens.toLocaleString()}`)
