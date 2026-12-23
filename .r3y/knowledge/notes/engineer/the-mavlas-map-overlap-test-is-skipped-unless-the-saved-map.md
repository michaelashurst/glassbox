---
id: les_01MAG833ERCMMTAF9BGPEMFWNB
role: engineer
version: 1
where: packages/glassbox/test/viewer-layout-overlap.test.ts
written: 2026-12-23
source: run run_01MAG80MSP8SDCA9FQ9H0A8VCG
---

# The Mavlas map overlap test is skipped unless the saved map is restored

The Map layout test checks Mavlas's real map only when `.trial/mavlas/.glassbox/map.yaml` exists; otherwise only the synthetic map is checked and the Mavlas case is skipped, which looks green. Run `node tools/demo/mavlas.mjs setup` first (it restores the saved map in seconds) before calling a layout change tested on Mavlas.
