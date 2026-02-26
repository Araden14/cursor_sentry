# ai-code-trace

Track and visualize AI-generated code in your projects using the [Agent Trace](https://agent-trace.dev/) open specification.

Records when and where AI coding tools (Cursor, Claude Code, etc.) generate or modify code, and provides a web dashboard to explore that history.

## Quick Start

```bash
# Install
npm install ai-code-trace

# Initialize hooks for Cursor + Claude Code
npx ai-code-trace init

# Launch the dashboard
npx ai-code-trace dashboard
```

## What It Does

- **Hooks into AI tools** — Automatically captures trace records when Cursor or Claude Code write/edit files
- **Stores JSONL traces** — Writes to `.agent-trace/traces.jsonl` following the Agent Trace v0.1.0 spec
- **Web dashboard** — Visual overview of AI vs human contributions, models used, files touched, and activity timeline
- **CLI stats** — Quick terminal stats without launching the browser

## Commands

| Command | Description |
|---|---|
| `ai-code-trace init` | Initialize tracing and install hooks |
| `ai-code-trace dashboard [--port 3000]` | Launch web dashboard |
| `ai-code-trace stats` | Show trace stats in terminal |
| `ai-code-trace list [n]` | List last N traces |
| `ai-code-trace hooks [cursor\|claude\|all]` | Install hooks for specific tools |

## Agent Trace Spec

Traces follow the [Agent Trace v0.1.0](https://agent-trace.dev/) format:

```json
{
  "version": "0.1.0",
  "id": "uuid",
  "timestamp": "2026-01-23T14:30:00Z",
  "vcs": { "type": "git", "revision": "a1b2c3d..." },
  "tool": { "name": "cursor", "version": "2.4.0" },
  "files": [{
    "path": "src/utils/parser.ts",
    "conversations": [{
      "contributor": { "type": "ai", "model_id": "anthropic/claude-opus-4-5-20251101" },
      "ranges": [{ "start_line": 42, "end_line": 67 }]
    }]
  }]
}
```

Each trace records: which file, which lines, which AI model, which tool, and when.

## Programmatic API

```typescript
import {
  createTrace,
  appendTrace,
  readAllTraces,
  computeStats,
  installAllHooks,
} from "ai-code-trace";

// Create and store a trace
const trace = createTrace("ai", "src/index.ts", {
  model: "claude-opus-4-5-20251101",
  rangePositions: [{ start_line: 1, end_line: 50 }],
});
appendTrace(trace);

// Read all traces
const traces = readAllTraces();
const stats = computeStats(traces);
```

## Dashboard

The dashboard shows:

- **Overview** — Total traces, files, lines attributed, AI contribution percentage
- **Contributor breakdown** — Visual bar of AI / human / mixed / unknown
- **Models used** — Which AI models generated code
- **Activity timeline** — Stacked bar chart by day and contributor type
- **Files table** — Searchable list of all files with AI attribution details
- **Activity log** — Chronological feed of recent AI edits

## License

MIT
