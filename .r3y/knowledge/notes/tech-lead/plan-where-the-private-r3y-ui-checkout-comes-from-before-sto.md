---
id: les_01MA644TQYFW1CE883N76WNK1W
role: tech-lead
version: 2
written: 2026-12-19
source: run run_01MA6408Y6W6S33R6C6XC2V93K
---

# Plan the real repo (r3y UI, Mavlas) into the first Story, not the last

glassbox criteria are often measured on a real repo that engineers' workspaces don't have: r3y's private UI, or Mavlas for .NET. Twice now the Stories passed on the fixture only and the real repo was left to a final Story or the person. Story 71 then hit bugs only r3y's UI showed. In the .NET Epic the person found 26 of 75 wrong routes and 46 dropped claims at Review, and eight fix rounds followed.

When planning:
- name where the clone lives (`.trial/<name>`), and put the Story that first needs it early;
- have that Story add the demo setup (`.r3y/preview.json`) that clones the repo and serves a saved map, so the person can see the real map at Review;
- say in each later Story's Build notes to run its change on the real repo, and that a skipped real-repo check is not "met".
