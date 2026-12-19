---
id: les_01MA644WWFDSJPTPE8ACGM32M9
role: engineer
version: 1
written: 2026-12-19
source: run run_01MA6408Y6W6S33R6C6XC2V93K
---

# Paid `map --claude` runs: one per Story, reuse claims.json for any re-run

`glassbox map --claude` costs real money (ufo about $5, r3y's UI about $10) and has no spend cap of its own. The run leaves claims.json behind, and `glassbox map <repo> --claims <file>` rebuilds the map from it for nothing. After a fix or a send-back, rebuild from the saved claims.json; only run `--claude` again when the prompts or the grouping changed, and say so in an assumption line.
