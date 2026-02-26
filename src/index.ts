// Public API
export type {
  TraceRecord,
  FileEntry,
  Conversation,
  Range,
  RangePosition,
  Contributor,
  ContributorType,
  Vcs,
  VcsType,
  Tool,
  FileEdit,
  HookInput,
  RelatedResource,
  TraceStats,
} from "./types";

export {
  createTrace,
  appendTrace,
  readAllTraces,
  computeStats,
  computeRangePositions,
  computeContentHash,
  normalizeModelId,
  getWorkspaceRoot,
  getVcsInfo,
  getToolInfo,
  getTracePath,
  getTraceDir,
  toRelativePath,
  tryReadFile,
  ensureTraceDir,
} from "./trace-store";

export { processHookInput, runHookFromStdin } from "./trace-hook";

export {
  installCursorHooks,
  installClaudeHooks,
  installAllHooks,
} from "./hook-installer";
