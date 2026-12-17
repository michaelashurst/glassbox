// glassbox: a `node --test` reporter that writes each test's file, describe path and status as
// JSON lines to $GLASSBOX_NODE_REPORT, in the order the run reports them. It prints nothing.
import { appendFileSync } from "node:fs";

export default async function* glassboxReporter(source) {
  const out = process.env.GLASSBOX_NODE_REPORT;
  // The names of the tests and suites open at each nesting level of the file being reported.
  const stack = [];
  for await (const event of source) {
    const d = event.data;
    if (!d || !out) continue;
    if (event.type === "test:start") {
      stack[d.nesting] = d.name;
      stack.length = d.nesting + 1;
    } else if (event.type === "test:pass" || event.type === "test:fail") {
      // A suite is reported too, after its tests; it is a describe, not a test.
      if (d.details?.type === "suite") continue;
      const status = d.skip !== undefined && d.skip !== false ? "skipped" : d.todo !== undefined && d.todo !== false ? "skipped" : event.type === "test:pass" ? "passed" : "failed";
      const path = [...stack.slice(0, d.nesting), d.name];
      appendFileSync(out, JSON.stringify({ file: d.file ?? null, path, status }) + "\n");
    }
  }
}
