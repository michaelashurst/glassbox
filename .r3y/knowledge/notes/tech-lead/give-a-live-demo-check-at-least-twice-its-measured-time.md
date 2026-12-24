---
id: les_01MAJXKWS33H4847RT88RR6ZRE
role: tech-lead
version: 1
where: .r3y/preview.json
written: 2026-12-24
source: run run_01MAJXHCRJRBZZPHD75E5PP825
---

# Give a live demo check at least twice its measured time

The live Mavlas checks in `.r3y/preview.json` (c6–c8) run Chrome against the running viewer, and the viewer may read C# through the .NET SDK. Their time varies with how busy the machine is. c8 had a 1-minute limit and usually finished just under it. At 1m02s it failed and broke main's demo, after a merge that never touched it, and that took a whole "Mend main's demo" Epic to fix. When you plan or review a Story that adds or changes a live check, ask for its measured time in an assumption line and set `minutes` to at least twice that. Keep the script's own browser timeout under the check's limit.
