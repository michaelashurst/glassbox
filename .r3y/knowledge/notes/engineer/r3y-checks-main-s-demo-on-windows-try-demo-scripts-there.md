---
id: les_01MAG831BFAJR1P2993TGTR6P4
role: engineer
version: 1
where: tools/demo/**
written: 2026-12-23
source: run run_01MAG80MSP8SDCA9FQ9H0A8VCG
---

# r3y checks main's demo on Windows: try demo scripts there

r3y runs main's demo and its checks on the person's Windows machine. A demo script that only looks in Mac or Linux places for a tool (Chrome, a SDK) breaks main's demo there, as the Mavlas screenshot script did after the .NET Epic. When you add or change a script under `tools/demo/`, give it Windows paths or an environment variable, and run it once in your own copy before review.
