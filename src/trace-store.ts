import { execFileSync } from "child_process";
import { existsSync, mkdirSync, appendFileSync, readFileSync, writeFileSync } from "fs";
import { join, relative } from "path";
import * as crypto from "crypto";
import type {
  TraceRecord,
  FileEntry,
  Conversation,
  Range,
  RangePosition,
  FileEdit,
  ContributorType,
  Vcs,
  Tool,
  TraceStats,
} from "./types";

const TRACE_DIR = ".agent-trace";
const TRACE_FILE = "traces.jsonl";

export function getWorkspaceRoot(): string {
  return (
    process.env.CURSOR_PROJECT_DIR ??
    process.env.CLAUDE_PROJECT_DIR ??
    tryGitRoot() ??
    process.cwd()
  );
}

function tryGitRoot(): string | undefined {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      encoding: "utf-8",
    }).trim();
  } catch {
    return undefined;
  }
}

export function getToolInfo(): Tool {
  if (process.env.CURSOR_VERSION)
    return { name: "cursor", version: process.env.CURSOR_VERSION };
  if (process.env.CLAUDE_PROJECT_DIR) return { name: "claude-code" };
  return { name: "unknown" };
}

export function getVcsInfo(cwd: string): Vcs | undefined {
  try {
    const revision = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd,
      encoding: "utf-8",
    }).trim();
    return { type: "git", revision };
  } catch {
    return undefined;
  }
}

export function toRelativePath(absolutePath: string, root: string): string {
  return absolutePath.startsWith(root)
    ? relative(root, absolutePath)
    : absolutePath;
}

export function normalizeModelId(model?: string): string | undefined {
  if (!model) return undefined;
  if (model.includes("/")) return model;
  const prefixes: Record<string, string> = {
    "claude-": "anthropic",
    "gpt-": "openai",
    "o1": "openai",
    "o3": "openai",
    "gemini-": "google",
  };
  for (const [prefix, provider] of Object.entries(prefixes)) {
    if (model.startsWith(prefix)) return `${provider}/${model}`;
  }
  return model;
}

export function computeContentHash(content: string): string {
  const hash = crypto.createHash("sha256").update(content).digest("hex").slice(0, 16);
  return `sha256:${hash}`;
}

export function computeRangePositions(
  edits: FileEdit[],
  fileContent?: string
): RangePosition[] {
  return edits
    .filter((e) => e.new_string)
    .map((edit) => {
      if (edit.range) {
        return {
          start_line: edit.range.start_line_number,
          end_line: edit.range.end_line_number,
        };
      }
      const lineCount = edit.new_string.split("\n").length;
      if (fileContent) {
        const idx = fileContent.indexOf(edit.new_string);
        if (idx !== -1) {
          const startLine =
            fileContent.substring(0, idx).split("\n").length;
          return { start_line: startLine, end_line: startLine + lineCount - 1 };
        }
      }
      return { start_line: 1, end_line: lineCount };
    });
}

export function getTracePath(root?: string): string {
  const workspace = root ?? getWorkspaceRoot();
  return join(workspace, TRACE_DIR, TRACE_FILE);
}

export function getTraceDir(root?: string): string {
  const workspace = root ?? getWorkspaceRoot();
  return join(workspace, TRACE_DIR);
}

export function createTrace(
  type: ContributorType,
  filePath: string,
  opts: {
    model?: string;
    rangePositions?: RangePosition[];
    transcript?: string | null;
    metadata?: Record<string, unknown>;
  } = {}
): TraceRecord {
  const root = getWorkspaceRoot();
  const modelId = normalizeModelId(opts.model);
  const conversationUrl = opts.transcript
    ? `file://${opts.transcript}`
    : undefined;

  const ranges: Range[] = opts.rangePositions?.length
    ? opts.rangePositions.map((pos) => ({ ...pos }))
    : [{ start_line: 1, end_line: 1 }];

  const conversation: Conversation = {
    url: conversationUrl,
    contributor: { type, model_id: modelId },
    ranges,
  };

  return {
    version: "0.1.0",
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    vcs: getVcsInfo(root),
    tool: getToolInfo(),
    files: [
      {
        path: toRelativePath(filePath, root),
        conversations: [conversation],
      },
    ],
    metadata: opts.metadata,
  };
}

export function appendTrace(trace: TraceRecord, root?: string): void {
  const workspace = root ?? getWorkspaceRoot();
  const filePath = join(workspace, TRACE_DIR, TRACE_FILE);
  const dir = join(workspace, TRACE_DIR);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  appendFileSync(filePath, JSON.stringify(trace) + "\n", "utf-8");
}

export function readAllTraces(root?: string): TraceRecord[] {
  const filePath = getTracePath(root);
  if (!existsSync(filePath)) return [];
  const content = readFileSync(filePath, "utf-8");
  return content
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      try {
        return JSON.parse(line) as TraceRecord;
      } catch {
        return null;
      }
    })
    .filter((t): t is TraceRecord => t !== null);
}

export function tryReadFile(path: string): string | undefined {
  try {
    return readFileSync(path, "utf-8");
  } catch {
    return undefined;
  }
}

export function computeStats(traces: TraceRecord[]): TraceStats {
  const stats: TraceStats = {
    totalTraces: traces.length,
    totalFiles: 0,
    totalLinesAttributed: 0,
    byContributorType: { human: 0, ai: 0, mixed: 0, unknown: 0 },
    byModel: {},
    byTool: {},
    byFile: {},
    timeline: [],
  };

  const fileSet = new Set<string>();
  const dailyCounts: Record<string, { count: number; byType: Record<ContributorType, number> }> = {};

  for (const trace of traces) {
    // Tool stats
    if (trace.tool) {
      const toolKey = trace.tool.name;
      stats.byTool[toolKey] = (stats.byTool[toolKey] ?? 0) + 1;
    }

    // Date for timeline
    const date = trace.timestamp.slice(0, 10);
    if (!dailyCounts[date]) {
      dailyCounts[date] = { count: 0, byType: { human: 0, ai: 0, mixed: 0, unknown: 0 } };
    }
    dailyCounts[date].count++;

    for (const file of trace.files) {
      // Skip internal tracking files
      if (file.path.startsWith(".")) continue;

      fileSet.add(file.path);

      if (!stats.byFile[file.path]) {
        stats.byFile[file.path] = {
          traces: 0,
          lines: 0,
          contributorTypes: [],
          models: [],
          lastModified: trace.timestamp,
        };
      }

      const fileStat = stats.byFile[file.path];
      fileStat.traces++;
      if (trace.timestamp > fileStat.lastModified) {
        fileStat.lastModified = trace.timestamp;
      }

      for (const conv of file.conversations) {
        const contribType = conv.contributor?.type ?? "unknown";
        stats.byContributorType[contribType]++;
        dailyCounts[date].byType[contribType]++;

        if (!fileStat.contributorTypes.includes(contribType)) {
          fileStat.contributorTypes.push(contribType);
        }

        if (conv.contributor?.model_id) {
          const model = conv.contributor.model_id;
          stats.byModel[model] = (stats.byModel[model] ?? 0) + 1;
          if (!fileStat.models.includes(model)) {
            fileStat.models.push(model);
          }
        }

        for (const range of conv.ranges) {
          const lines = range.end_line - range.start_line + 1;
          stats.totalLinesAttributed += lines;
          fileStat.lines += lines;
        }
      }
    }
  }

  stats.totalFiles = fileSet.size;

  stats.timeline = Object.entries(dailyCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, data]) => ({ date, ...data }));

  return stats;
}

export function ensureTraceDir(root?: string): void {
  const dir = getTraceDir(root);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  // Ensure .gitignore exists in .agent-trace to avoid committing traces if desired
  const gitignorePath = join(dir, ".gitignore");
  if (!existsSync(gitignorePath)) {
    writeFileSync(gitignorePath, "# Optionally ignore traces\n# traces.jsonl\n", "utf-8");
  }
}
