# Decision log

## Decided

- **5 Dec 2026, name**: glassbox. A box you can see into: what the software does, without opening it up.
- **5 Dec 2026, public repository**: michaelashurst/glassbox is public.
- **5 Dec 2026, backlog**: GitHub issues are the backlog. Ideas are issues with the `idea` label. No GitHub Projects board.
- **5 Dec 2026, merges**: squash merges only.
- **5 Dec 2026, first language**: TypeScript, tried on our own repositories first.
- **5 Dec 2026, licence**: MIT. The least friction for a small developer tool; can move to Apache 2.0 later while Michael is the only contributor.
- **5 Dec 2026, runs in r3y**: glassbox is an r3y project with r3y's own agents and workflows.

## Open

- **Skill, crawler or both?** Explore in idea #1. The proposal in Target architecture is both: a crawler for facts, Claude for meaning.
- **Where the map file lives and its format.**
- **How behaviours are matched to tests.** Per-test coverage, test names, Claude reading test bodies, or a mix.
