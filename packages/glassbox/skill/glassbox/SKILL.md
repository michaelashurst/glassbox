---
name: glassbox
description: Use when asked what a repo does, where something is, how a part fits together, or what verifies a behaviour (for example "what does this repo do?", "where is X handled?", "what tests X?"). Builds glassbox's map of the repo when it is missing, then answers from it with cited components, behaviours, status, files and lines.
---

# glassbox

glassbox reads a repo and keeps a map of it in `<repo>/.glassbox/map.yaml`: components, their behaviours (each with a `status`: verified, failing, skipped or unverified), the connections between components, and the gaps it could not cover. Answer from the map, not from memory or a fresh skim of the code. The `glassbox` command must be on PATH.

## 1. Find the map

Look for `<repo>/.glassbox/map.yaml` (the repo is the current folder unless the person names another).

### The map is missing

Tell the person, before you start, that building the map makes Claude calls: it costs tokens and takes minutes, and the cost and time are written to `.glassbox/map-run.json`. Then run:

```
glassbox crawl <repo>
glassbox map <repo> --claude
```

If a command fails, report its message and stop; do not guess an answer. When both succeed, answer from the new map.

### The map is from an older commit

Compare the map's `commit` with `git rev-parse HEAD`. If they differ:

1. Say which commit the map describes and that the repo has moved on.
2. Answer from the old map anyway, and say the answer may be out of date.
3. Offer to rebuild (same two commands as above). Rebuild only if the person says yes.

## 2. Answer from the map

If glassbox's tools are available in this session, ask them about the map: `list_components` for what the components are, `component` for one in full (behaviours, status, verifying tests, cited files and lines), `tests_covering` for the tests that cover a function, and `list_gaps` for the gaps (optionally one kind). They read the saved map and say which commit it is from; handle a stale map as in section 1 (say the commit, rebuild only on a yes). If the tools are not available, read `map.yaml` directly.

Reading `map.yaml` directly, use `components` (name, summary, code, inputs, outputs, behaviours), `connections` (who calls whom), `tests` and `gaps`.

- Name the components and behaviours you used.
- For each behaviour give its `status`, and the file and line refs the map gives as `evidence` and `verified_by`, exactly as written.
- An `unverified` behaviour has no passing test behind it: say so rather than presenting it as proven. Mention relevant `gaps`.

## 3. Code-level questions

The map does not hold every function. For callers, callees, the code of a function, or the tests for a function, use glassbox's tools (an MCP server over the crawl's `facts.json` and the saved map). Start it with:

```
glassbox tools <repo>
```

The tools are `list_components`, `component`, `tests_covering`, `list_gaps`, `list_clusters`, `list_entry_points`, `cluster`, `get_declaration`, `callers`, `callees`, `tests_for` and `code`. Use `callers` and `callees` for who calls what, `tests_for` for what tests a function, and `code` for its source. Cite what they return.

If the tools are not available in this session, say so; do not answer code-level questions by guessing.

## Other commands

- `glassbox view <repo> --no-open` serves the map in a browser viewer.
- `glassbox diff <old> <new>` lists what changed between two maps.
