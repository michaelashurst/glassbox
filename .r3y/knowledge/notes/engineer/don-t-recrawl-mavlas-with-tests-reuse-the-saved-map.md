---
id: les_01MADQBBV6RX66XTQCA6DHH3R1
role: engineer
version: 1
where: tools/demo/**
written: 2026-12-22
source: run run_01MADQ8JRAC97YWB2BYAWYET9Y
---

# Don't recrawl Mavlas with tests: reuse the saved map

A full Mavlas crawl with tests takes about 82 minutes, and `map --claude` on it costs real money. `node tools/demo/mavlas.mjs setup` restores the saved map from `~/.glassbox/mavlas-saved` into `.trial/mavlas/.glassbox`. For crawler fixes that don't touch tests, use `glassbox crawl --no-tests --solution services/Mavlas.slnx .trial/mavlas`. Rebuild claims with `map --claims` from the saved run rather than calling Claude again.
