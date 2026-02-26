/**
 * Core types implementing the Agent Trace specification v0.1.0
 * @see https://agent-trace.dev/
 */

export type ContributorType = "human" | "ai" | "mixed" | "unknown";

export type VcsType = "git" | "jj" | "hg" | "svn";

export interface Contributor {
  /** The type of contributor */
  type: ContributorType;
  /** Model identifier following models.dev convention (e.g., 'anthropic/claude-opus-4-5-20251101') */
  model_id?: string;
}

export interface Range {
  /** 1-indexed start line number */
  start_line: number;
  /** 1-indexed end line number */
  end_line: number;
  /** Hash of attributed content for position-independent tracking */
  content_hash?: string;
  /** Override contributor for this specific range */
  contributor?: Contributor;
}

export interface RelatedResource {
  type: string;
  url: string;
}

export interface Conversation {
  /** URL to the conversation that produced this code */
  url?: string;
  /** The contributor for ranges in this conversation */
  contributor?: Contributor;
  /** Array of line ranges produced by this conversation */
  ranges: Range[];
  /** Other related resources */
  related?: RelatedResource[];
}

export interface FileEntry {
  /** Relative file path from repository root */
  path: string;
  /** Array of conversations that contributed to this file */
  conversations: Conversation[];
}

export interface Vcs {
  /** Version control system type */
  type: VcsType;
  /** Revision identifier (e.g., git commit SHA) */
  revision: string;
}

export interface Tool {
  /** Name of the tool that produced the code */
  name: string;
  /** Version of the tool */
  version?: string;
}

export interface TraceRecord {
  /** Agent Trace specification version */
  version: string;
  /** Unique identifier for this trace record (UUID) */
  id: string;
  /** RFC 3339 timestamp when trace was recorded */
  timestamp: string;
  /** Version control system information */
  vcs?: Vcs;
  /** The tool that generated this trace */
  tool?: Tool;
  /** Array of files with attributed ranges */
  files: FileEntry[];
  /** Additional implementation-specific metadata */
  metadata?: Record<string, unknown>;
}

export interface FileEdit {
  old_string: string;
  new_string: string;
  range?: {
    start_line_number: number;
    end_line_number: number;
    start_column: number;
    end_column: number;
  };
}

export interface RangePosition {
  start_line: number;
  end_line: number;
}

/** Hook input from Cursor or Claude Code */
export interface HookInput {
  hook_event_name: string;
  model?: string;
  transcript_path?: string | null;
  conversation_id?: string;
  generation_id?: string;
  session_id?: string;
  file_path?: string;
  edits?: FileEdit[];
  command?: string;
  duration?: number;
  output?: string;
  is_background_agent?: boolean;
  composer_mode?: string;
  reason?: string;
  duration_ms?: number;
  tool_name?: string;
  tool_input?: {
    file_path?: string;
    new_string?: string;
    old_string?: string;
    command?: string;
  };
  tool_use_id?: string;
  source?: string;
  cwd?: string;
}

/** Aggregated stats for the dashboard */
export interface TraceStats {
  totalTraces: number;
  totalFiles: number;
  totalLinesAttributed: number;
  byContributorType: Record<ContributorType, number>;
  byModel: Record<string, number>;
  byTool: Record<string, number>;
  byFile: Record<string, {
    traces: number;
    lines: number;
    contributorTypes: ContributorType[];
    models: string[];
    lastModified: string;
  }>;
  timeline: Array<{
    date: string;
    count: number;
    byType: Record<ContributorType, number>;
  }>;
}
