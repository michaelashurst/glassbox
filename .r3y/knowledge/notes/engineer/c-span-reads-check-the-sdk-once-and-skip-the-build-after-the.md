---
id: les_01MAJXM1RA7C9CP5EBPZHVS955
role: engineer
version: 1
where: packages/glassbox/src/dotnet.ts
written: 2026-12-24
source: run run_01MAJXHCRJRBZZPHD75E5PP825
---

# C# span reads check the SDK once and skip the build after the first

In `packages/glassbox/src/dotnet.ts`, `requireDotnetSdk()` remembers a passed SDK check for the process. `readDotnetSpans` adds `--no-build` to `dotnet run` once one span read has succeeded. Without these, every cited C# file paid for an SDK listing and a build check, which made Mavlas pages slow in the viewer. If the helper in `packages/glassbox-dotnet/` changes while a viewer is running, restart the viewer to pick it up.
