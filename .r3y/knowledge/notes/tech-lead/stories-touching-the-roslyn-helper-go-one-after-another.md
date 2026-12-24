---
id: les_01MADQB535NW8ZCC5P4E032RE7
role: tech-lead
version: 1
where: packages/glassbox-dotnet/**
written: 2026-12-22
source: run run_01MADQ8JRAC97YWB2BYAWYET9Y
---

# Stories touching the Roslyn helper go one after another

The .NET crawler's helper in `packages/glassbox-dotnet/` (Program.cs, Calls.cs, Entry.cs) is shared by nearly every .NET Story: declarations, calls, spans for the viewer, endpoints. In the .NET Epic, #75 and #78 were built side by side, and merging them left a compile break in the helper that #76 had to fix. When planning, put Stories that change the helper's output one after another, even if their TypeScript sides look separate.
