---
id: les_01MAJXKZH4M8XQ4ST534DDPJ33
role: engineer
version: 1
where: tools/demo/**
written: 2026-12-24
source: run run_01MAJXHCRJRBZZPHD75E5PP825
---

# When mending one demo check, find why it is slow, not only the limit

Story #96's mend did more than raise c8's limit from 1 to 2 minutes. It found the cost: each C# file a page cited ran `dotnet --list-sdks` plus a `dotnet run` build check. It removed that cost too, so the check has room to spare and main's demo doesn't break again at the next slow moment. If you can't run the live check yourself, say so in an assumption line and name what you measured instead, such as the time of the span read from a test.
