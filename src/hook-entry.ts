#!/usr/bin/env node
import { runHookFromStdin } from "./trace-hook";

runHookFromStdin().catch((err) => {
  console.error("ai-code-trace hook error:", err);
  process.exit(1);
});
