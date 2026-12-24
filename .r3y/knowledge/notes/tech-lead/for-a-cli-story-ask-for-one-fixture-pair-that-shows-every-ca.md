---
id: les_01MAJW3EX2MM3M9BM8GP24ZJSX
role: tech-lead
version: 1
where: packages/glassbox/**
written: 2026-12-24
source: run run_01MAJVWHTHMC0EH7BVED7BPHEF
---

# For a CLI Story, ask for one fixture pair that shows every case

In the diff Epic the Build notes asked for two small hand-written maps (`test/fixtures/diff/old.yaml` and `new.yaml`). Every case had to show in one run of the command, and the second Story was told to extend the same pair. Both Stories passed review on their first try in 2 runs each. The same pair then gave the unit tests, the README example and the demo script, with no model call or server. For a new command, ask for a fixture pair like this in the first Story's Build notes, and have later Stories extend it rather than add new fixtures.
