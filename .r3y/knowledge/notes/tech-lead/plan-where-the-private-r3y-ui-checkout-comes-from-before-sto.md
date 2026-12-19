---
id: les_01MA644TQYFW1CE883N76WNK1W
role: tech-lead
version: 1
written: 2026-12-19
source: run run_01MA6408Y6W6S33R6C6XC2V93K
---

# Plan where the private r3y UI checkout comes from before Stories that need it

Several glassbox criteria are measured on r3y's web UI, a private repo. Engineers' workspaces don't have it unless someone puts it there (Story 71 used `.trial/r3y-ui/ui`). In the last Epic, Stories 62 and 64 merged with their r3y UI criteria not run, and Story 71 then hit bugs only that repo showed. When planning, name the Story that first needs the checkout, put it early, and say in its Build notes where the checkout lives and that a skipped real-repo check is not "met".
