---
id: les_01MADQB7EKECZNXDDY88AJ0NNW
role: tech-lead
version: 1
written: 2026-12-22
source: run run_01MADQ8JRAC97YWB2BYAWYET9Y
---

# Build notes should name an approach an engineer can verify, with a time budget

Story #77's Build notes asked for an in-process VSTest collector that reads coverlet's counters per test. The engineer couldn't verify it and fell back to one coverlet run per test class. On Mavlas that takes about 82 minutes, because each class starts its own Postgres. #77 was sent back twice and was the costliest Story in the Epic. When a Build note picks a risky approach, give a small spike to prove it first, and the run time on the real repo that is acceptable. Then the fallback's cost is known before it is chosen.
