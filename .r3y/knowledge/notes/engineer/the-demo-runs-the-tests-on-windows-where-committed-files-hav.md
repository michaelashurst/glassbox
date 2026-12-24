---
id: les_01MAKS72P017HYBVG99JYVDJV5
role: engineer
version: 1
where: packages/glassbox/test/**
written: 2026-12-24
source: run run_01MAKS42D4V5SV4MAN08ENX3VH
---

# The demo runs the tests on Windows, where committed files have CRLF

The person's demo runs `run.commands` from `.r3y/preview.json` on a Windows copy, where git checks text files out with CRLF line endings. A test that reads a committed file and matches on "\n" can pass in your copy and fail there. In the skill Epic, `skill.test.ts` failed this way at Review and needed a fix run. When a test reads a Markdown, YAML or source file from the repo, normalise the line endings as the package's other tests do.
