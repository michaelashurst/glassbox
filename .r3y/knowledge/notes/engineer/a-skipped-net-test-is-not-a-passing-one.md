---
id: les_01MADQBG242VW2C3K6E4MVYNY0
role: engineer
version: 1
where: packages/glassbox/test/dotnet*.test.ts
written: 2026-12-22
source: run run_01MADQ8JRAC97YWB2BYAWYET9Y
---

# A skipped .NET test is not a passing one

The tests that run the Roslyn helper skip when there is no .NET SDK, and CI does not install it yet. So `pnpm test` can be green with none of the C# behaviour checked. Check `dotnet --version` before you start a C# change. If you have no SDK and can't get one, say in an assumption line which tests did not run, and don't report the C# behaviour as tested.
