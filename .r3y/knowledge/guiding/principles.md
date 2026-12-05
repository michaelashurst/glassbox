# glassbox principles

1. **Never make the reader open the code.** Every screen answers its question in domain words. Code is one click away as evidence, never the explanation.
2. **Every claim has evidence.** A behaviour, input, output or connection on the map points to the code or test it came from. A claim with no evidence is shown as a guess, never as fact.
3. **Tests are the strongest evidence.** A behaviour verified by a passing test outranks one inferred from code; one inferred from code outranks one inferred from names.
4. **Show the gaps.** Unverified behaviours, untested components and tests that verify nothing stated are first-class on the map, not hidden.
5. **Facts from tools, meaning from Claude.** Structure, calls, schemas and test coverage are read by tools, deterministically. Claude names components and writes behaviours, and must cite the facts it used.
6. **The map lives with the code.** It is a file in the repository, regenerated on each change, so a pull request can be reviewed at map level and the map never drifts.
7. **Plain words.** Write for someone who has never seen the code: short sentences, no jargon a newcomer wouldn't know.
8. **Small and useful first.** One language (TypeScript) and our own repositories before anything general.
