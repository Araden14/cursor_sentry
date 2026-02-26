import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { getWorkspaceRoot, ensureTraceDir } from "./trace-store";

interface CursorRule {
  event: string;
  command: string;
}

interface ClaudeHook {
  type: string;
  event: string;
  command: string;
}

/**
 * Install trace hooks for Cursor IDE.
 * Creates/updates .cursor/hooks.json with agent-trace hook entries.
 */
export function installCursorHooks(root?: string): { installed: boolean; path: string } {
  const workspace = root ?? getWorkspaceRoot();
  const hooksDir = join(workspace, ".cursor");
  const hooksFile = join(hooksDir, "hooks.json");

  if (!existsSync(hooksDir)) mkdirSync(hooksDir, { recursive: true });

  const hookCommand = "node node_modules/ai-code-trace/dist/hook-entry.js";

  const events = [
    "afterFileEdit",
    "afterTabFileEdit",
    "afterShellExecution",
    "sessionStart",
    "sessionEnd",
  ];

  let existing: { hooks?: CursorRule[] } = {};
  if (existsSync(hooksFile)) {
    try {
      existing = JSON.parse(readFileSync(hooksFile, "utf-8"));
    } catch {
      existing = {};
    }
  }

  const existingHooks = existing.hooks ?? [];
  // Remove old ai-code-trace hooks
  const filtered = existingHooks.filter(
    (h) => !h.command.includes("ai-code-trace")
  );

  const newHooks = events.map((event) => ({
    event,
    command: hookCommand,
  }));

  existing.hooks = [...filtered, ...newHooks];
  writeFileSync(hooksFile, JSON.stringify(existing, null, 2) + "\n", "utf-8");

  ensureTraceDir(workspace);

  return { installed: true, path: hooksFile };
}

/**
 * Install trace hooks for Claude Code.
 * Creates/updates .claude/settings.json with agent-trace hook entries.
 */
export function installClaudeHooks(root?: string): { installed: boolean; path: string } {
  const workspace = root ?? getWorkspaceRoot();
  const settingsDir = join(workspace, ".claude");
  const settingsFile = join(settingsDir, "settings.json");

  if (!existsSync(settingsDir)) mkdirSync(settingsDir, { recursive: true });

  const hookCommand = "node node_modules/ai-code-trace/dist/hook-entry.js";

  let settings: Record<string, unknown> = {};
  if (existsSync(settingsFile)) {
    try {
      settings = JSON.parse(readFileSync(settingsFile, "utf-8"));
    } catch {
      settings = {};
    }
  }

  const hooks = (settings.hooks ?? []) as ClaudeHook[];
  // Remove old ai-code-trace hooks
  const filtered = hooks.filter(
    (h) => !h.command.includes("ai-code-trace")
  );

  filtered.push({
    type: "hook",
    event: "PostToolUse",
    command: hookCommand,
  });
  filtered.push({
    type: "hook",
    event: "SessionStart",
    command: hookCommand,
  });
  filtered.push({
    type: "hook",
    event: "SessionEnd",
    command: hookCommand,
  });

  settings.hooks = filtered;
  writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + "\n", "utf-8");

  ensureTraceDir(workspace);

  return { installed: true, path: settingsFile };
}

/**
 * Install hooks for all detected AI tools.
 */
export function installAllHooks(root?: string): string[] {
  const results: string[] = [];

  try {
    const cursorResult = installCursorHooks(root);
    if (cursorResult.installed) results.push(`Cursor hooks: ${cursorResult.path}`);
  } catch (e) {
    results.push(`Cursor hooks: failed - ${e}`);
  }

  try {
    const claudeResult = installClaudeHooks(root);
    if (claudeResult.installed) results.push(`Claude Code hooks: ${claudeResult.path}`);
  } catch (e) {
    results.push(`Claude Code hooks: failed - ${e}`);
  }

  return results;
}
