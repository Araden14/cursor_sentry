#!/usr/bin/env node

import { installAllHooks, installCursorHooks, installClaudeHooks } from "./hook-installer";
import { readAllTraces, computeStats, getWorkspaceRoot, ensureTraceDir } from "./trace-store";
import { startDashboard } from "./dashboard";

const args = process.argv.slice(2);
const command = args[0];

function printUsage(): void {
  console.log(`
  ai-code-trace - Track AI-generated code using the Agent Trace spec

  Usage:
    ai-code-trace <command> [options]

  Commands:
    init              Initialize tracing & install hooks for Cursor + Claude Code
    hooks [target]    Install hooks for a specific tool (cursor|claude|all)
    dashboard [port]  Launch the web dashboard (default: port 3000)
    stats             Show trace statistics in the terminal
    list [n]          List the last N traces (default: 10)

  Options:
    --port, -p <n>    Port for the dashboard server
    --help, -h        Show this help message

  Examples:
    npx ai-code-trace init
    npx ai-code-trace dashboard --port 8080
    npx ai-code-trace stats
`);
}

function runInit(): void {
  console.log("\n  Initializing AI Code Trace...\n");
  const root = getWorkspaceRoot();
  ensureTraceDir(root);

  const results = installAllHooks(root);
  for (const r of results) {
    console.log(`  + ${r}`);
  }

  console.log(`\n  Trace directory: ${root}/.agent-trace/`);
  console.log(`  Traces will be written to: ${root}/.agent-trace/traces.jsonl`);
  console.log(`\n  Run 'npx ai-code-trace dashboard' to view traces in the browser.\n`);
}

function runHooks(): void {
  const target = args[1] ?? "all";
  const root = getWorkspaceRoot();

  switch (target) {
    case "cursor": {
      const r = installCursorHooks(root);
      console.log(`  Cursor hooks installed: ${r.path}`);
      break;
    }
    case "claude": {
      const r = installClaudeHooks(root);
      console.log(`  Claude Code hooks installed: ${r.path}`);
      break;
    }
    case "all": {
      const results = installAllHooks(root);
      for (const r of results) console.log(`  + ${r}`);
      break;
    }
    default:
      console.error(`  Unknown hook target: ${target}. Use: cursor, claude, or all`);
      process.exit(1);
  }
}

function runStats(): void {
  const root = getWorkspaceRoot();
  const traces = readAllTraces(root);
  const stats = computeStats(traces);

  console.log(`\n  AI Code Trace Statistics`);
  console.log(`  -----------------------`);
  console.log(`  Total traces:       ${stats.totalTraces}`);
  console.log(`  Files touched:      ${stats.totalFiles}`);
  console.log(`  Lines attributed:   ${stats.totalLinesAttributed}`);
  console.log(`\n  Contributions:`);
  console.log(`    AI:       ${stats.byContributorType.ai}`);
  console.log(`    Human:    ${stats.byContributorType.human}`);
  console.log(`    Mixed:    ${stats.byContributorType.mixed}`);
  console.log(`    Unknown:  ${stats.byContributorType.unknown}`);

  if (Object.keys(stats.byModel).length > 0) {
    console.log(`\n  Models:`);
    for (const [model, count] of Object.entries(stats.byModel).sort(
      (a, b) => b[1] - a[1]
    )) {
      console.log(`    ${model}: ${count}`);
    }
  }

  if (Object.keys(stats.byTool).length > 0) {
    console.log(`\n  Tools:`);
    for (const [tool, count] of Object.entries(stats.byTool).sort(
      (a, b) => b[1] - a[1]
    )) {
      console.log(`    ${tool}: ${count}`);
    }
  }

  const topFiles = Object.entries(stats.byFile)
    .sort((a, b) => b[1].traces - a[1].traces)
    .slice(0, 10);

  if (topFiles.length > 0) {
    console.log(`\n  Top files by trace count:`);
    for (const [path, info] of topFiles) {
      console.log(
        `    ${path} — ${info.traces} traces, ${info.lines} lines [${info.contributorTypes.join(", ")}]`
      );
    }
  }

  console.log();
}

function runList(): void {
  const count = parseInt(args[1] ?? "10", 10);
  const root = getWorkspaceRoot();
  const traces = readAllTraces(root);
  const recent = traces.slice(-count).reverse();

  if (recent.length === 0) {
    console.log("\n  No traces found. Run 'npx ai-code-trace init' to set up tracing.\n");
    return;
  }

  console.log(`\n  Last ${recent.length} traces:\n`);
  for (const t of recent) {
    const files = t.files.map((f) => f.path).join(", ");
    const type =
      t.files[0]?.conversations[0]?.contributor?.type ?? "unknown";
    const model =
      t.files[0]?.conversations[0]?.contributor?.model_id ?? "";
    const time = t.timestamp.slice(0, 19).replace("T", " ");
    console.log(`  ${time}  [${type}]  ${files}${model ? `  (${model})` : ""}`);
  }
  console.log();
}

function runDashboard(): void {
  let port = 3000;

  const portIdx = args.indexOf("--port");
  const pIdx = args.indexOf("-p");
  const pidx = portIdx !== -1 ? portIdx : pIdx;

  if (pidx !== -1 && args[pidx + 1]) {
    port = parseInt(args[pidx + 1], 10);
  } else if (args[1] && !args[1].startsWith("-")) {
    port = parseInt(args[1], 10);
  }

  if (isNaN(port) || port < 1 || port > 65535) {
    console.error("  Invalid port number");
    process.exit(1);
  }

  startDashboard(port);
}

switch (command) {
  case "init":
    runInit();
    break;
  case "hooks":
    runHooks();
    break;
  case "dashboard":
  case "dash":
  case "ui":
    runDashboard();
    break;
  case "stats":
    runStats();
    break;
  case "list":
  case "ls":
    runList();
    break;
  case "--help":
  case "-h":
  case "help":
  case undefined:
    printUsage();
    break;
  default:
    console.error(`  Unknown command: ${command}`);
    printUsage();
    process.exit(1);
}
