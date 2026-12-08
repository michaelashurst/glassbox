#!/usr/bin/env node
// glassbox command line. Node runs this TypeScript file directly (type stripping, Node 22.18+).
import { main } from "./main.ts";

process.exitCode = main(process.argv.slice(2));
