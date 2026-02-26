import {
  createTrace,
  appendTrace,
  computeRangePositions,
  tryReadFile,
} from "./trace-store";
import type { ContributorType, FileEdit, HookInput } from "./types";

/**
 * Hook handlers for different AI tool events.
 * These capture trace records when AI agents modify files.
 */
const handlers: Record<string, (input: HookInput) => void> = {
  // Cursor hooks
  afterFileEdit: (input) => {
    const rangePositions = computeRangePositions(
      input.edits ?? [],
      tryReadFile(input.file_path!)
    );
    appendTrace(
      createTrace("ai", input.file_path!, {
        model: input.model,
        rangePositions,
        transcript: input.transcript_path,
        metadata: {
          conversation_id: input.conversation_id,
          generation_id: input.generation_id,
        },
      })
    );
  },

  afterTabFileEdit: (input) => {
    const rangePositions = computeRangePositions(input.edits ?? []);
    appendTrace(
      createTrace("ai", input.file_path!, {
        model: input.model,
        rangePositions,
        metadata: {
          conversation_id: input.conversation_id,
          generation_id: input.generation_id,
        },
      })
    );
  },

  afterShellExecution: (input) => {
    appendTrace(
      createTrace("ai", ".shell-history", {
        model: input.model,
        transcript: input.transcript_path,
        metadata: {
          conversation_id: input.conversation_id,
          generation_id: input.generation_id,
          command: input.command,
          duration_ms: input.duration,
        },
      })
    );
  },

  sessionStart: (input) => {
    appendTrace(
      createTrace("ai", ".sessions", {
        model: input.model,
        metadata: {
          event: "session_start",
          session_id: input.session_id,
          conversation_id: input.conversation_id,
          is_background_agent: input.is_background_agent,
          composer_mode: input.composer_mode,
        },
      })
    );
  },

  sessionEnd: (input) => {
    appendTrace(
      createTrace("ai", ".sessions", {
        model: input.model,
        metadata: {
          event: "session_end",
          session_id: input.session_id,
          conversation_id: input.conversation_id,
          reason: input.reason,
          duration_ms: input.duration_ms,
        },
      })
    );
  },

  // Claude Code hooks
  PostToolUse: (input) => {
    const toolName = input.tool_name ?? "";
    const isFileEdit = toolName === "Write" || toolName === "Edit";
    const isBash = toolName === "Bash";

    if (!isFileEdit && !isBash) return;

    const file = isBash
      ? ".shell-history"
      : input.tool_input?.file_path ?? ".unknown";

    const rangePositions =
      isFileEdit && input.tool_input?.new_string
        ? computeRangePositions(
            [
              {
                old_string: input.tool_input.old_string ?? "",
                new_string: input.tool_input.new_string,
              },
            ],
            tryReadFile(input.tool_input.file_path!)
          )
        : undefined;

    appendTrace(
      createTrace("ai", file, {
        model: input.model,
        rangePositions,
        transcript: input.transcript_path,
        metadata: {
          session_id: input.session_id,
          tool_name: toolName,
          tool_use_id: input.tool_use_id,
          command: isBash ? input.tool_input?.command : undefined,
        },
      })
    );
  },

  SessionStart: (input) => {
    appendTrace(
      createTrace("ai", ".sessions", {
        model: input.model,
        metadata: {
          event: "session_start",
          session_id: input.session_id,
          source: input.source,
        },
      })
    );
  },

  SessionEnd: (input) => {
    appendTrace(
      createTrace("ai", ".sessions", {
        model: input.model,
        metadata: {
          event: "session_end",
          session_id: input.session_id,
          reason: input.reason,
        },
      })
    );
  },
};

/**
 * Process a hook event from stdin (JSON).
 * Called by Cursor/Claude Code when AI edits files.
 */
export async function processHookInput(jsonStr: string): Promise<void> {
  const trimmed = jsonStr.trim();
  if (!trimmed) return;

  const input = JSON.parse(trimmed) as HookInput;
  const handler = handlers[input.hook_event_name];
  if (handler) {
    handler(input);
  }
}

/**
 * Main entry point when run as a standalone hook script.
 * Reads JSON from stdin and processes the hook event.
 */
export async function runHookFromStdin(): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  const json = Buffer.concat(chunks).toString("utf-8");
  await processHookInput(json);
}
