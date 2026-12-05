# Delivery and testing

**Status: defaults for the first slice.** Change them here when the exploration picks a different stack.

## Stack

- TypeScript on Node 22, with pnpm.
- Tests with Vitest. Type checks with `tsc --noEmit`.
- The viewer is a static page that needs no server, so it can be opened from the repository or a pull request.

## How we work

- Small pull requests into `main`, squash-merged.
- Every behaviour glassbox claims for itself has a test. glassbox should map itself cleanly: an unverified behaviour on its own map is a bug.
- Fixture repositories under `fixtures/` with known components and behaviours, so the map's output can be checked exactly.
- Claude's output is checked by tests on its structure and evidence links, not on exact wording.

## Definition of done

- Tests and type checks pass.
- The README says how to use anything new.
- glassbox's own map has no new unverified behaviour.
