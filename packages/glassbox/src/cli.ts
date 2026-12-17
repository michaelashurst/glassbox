#!/usr/bin/env node
// glassbox command line. Node runs this TypeScript file directly (type stripping, Node 22.18+).
import { mainAsync } from "./main.ts";

process.exitCode = await mainAsync(process.argv.slice(2));
