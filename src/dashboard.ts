import * as http from "http";
import { readAllTraces, computeStats, getWorkspaceRoot } from "./trace-store";
import type { TraceRecord, TraceStats } from "./types";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function generateDashboardHtml(stats: TraceStats, traces: TraceRecord[]): string {
  const fileEntries = Object.entries(stats.byFile)
    .sort((a, b) => b[1].traces - a[1].traces);

  const modelEntries = Object.entries(stats.byModel)
    .sort((a, b) => b[1] - a[1]);

  const toolEntries = Object.entries(stats.byTool)
    .sort((a, b) => b[1] - a[1]);

  const totalContrib =
    stats.byContributorType.ai +
    stats.byContributorType.human +
    stats.byContributorType.mixed +
    stats.byContributorType.unknown;

  const aiPct = totalContrib > 0
    ? ((stats.byContributorType.ai / totalContrib) * 100).toFixed(1)
    : "0";

  // Build timeline chart data
  const timelineJson = JSON.stringify(stats.timeline);

  // Build file tree data for treemap
  const fileTreeJson = JSON.stringify(
    fileEntries.map(([path, info]) => ({
      path,
      traces: info.traces,
      lines: info.lines,
      types: info.contributorTypes,
      models: info.models,
      lastModified: info.lastModified,
    }))
  );

  // Recent traces (last 50)
  const recentTraces = traces
    .slice(-50)
    .reverse()
    .map((t) => ({
      id: t.id.slice(0, 8),
      time: t.timestamp,
      tool: t.tool?.name ?? "unknown",
      files: t.files.map((f) => f.path).join(", "),
      type: t.files[0]?.conversations[0]?.contributor?.type ?? "unknown",
      model: t.files[0]?.conversations[0]?.contributor?.model_id ?? "",
    }));
  const recentJson = JSON.stringify(recentTraces);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AI Code Trace Dashboard</title>
  <style>
    :root {
      --bg: #0d1117;
      --surface: #161b22;
      --surface2: #1c2333;
      --border: #30363d;
      --text: #e6edf3;
      --text-dim: #8b949e;
      --accent: #58a6ff;
      --ai: #a371f7;
      --human: #3fb950;
      --mixed: #d29922;
      --unknown: #8b949e;
      --danger: #f85149;
    }

    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }

    .header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 16px 24px;
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .header h1 {
      font-size: 20px;
      font-weight: 600;
      color: var(--text);
    }

    .header .badge {
      background: var(--ai);
      color: white;
      padding: 2px 10px;
      border-radius: 12px;
      font-size: 12px;
      font-weight: 600;
    }

    .header .spec-badge {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--text-dim);
      padding: 2px 10px;
      border-radius: 12px;
      font-size: 12px;
      margin-left: auto;
    }

    .container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 24px;
    }

    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }

    .stat-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 20px;
    }

    .stat-card .label {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--text-dim);
      margin-bottom: 4px;
    }

    .stat-card .value {
      font-size: 32px;
      font-weight: 700;
      color: var(--text);
    }

    .stat-card .sub {
      font-size: 13px;
      color: var(--text-dim);
      margin-top: 4px;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 24px;
    }

    @media (max-width: 900px) {
      .grid-2 { grid-template-columns: 1fr; }
    }

    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
    }

    .panel-header {
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
      font-weight: 600;
      font-size: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .panel-body {
      padding: 16px 20px;
    }

    .contributor-bar {
      display: flex;
      height: 28px;
      border-radius: 6px;
      overflow: hidden;
      margin-bottom: 16px;
    }

    .contributor-bar div {
      transition: width 0.3s;
      min-width: 2px;
    }

    .legend {
      display: flex;
      gap: 20px;
      flex-wrap: wrap;
    }

    .legend-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
    }

    .legend-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
    }

    .model-list, .tool-list {
      list-style: none;
    }

    .model-list li, .tool-list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
      font-size: 13px;
    }

    .model-list li:last-child, .tool-list li:last-child {
      border-bottom: none;
    }

    .count-badge {
      background: var(--surface2);
      padding: 2px 10px;
      border-radius: 10px;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-dim);
    }

    .file-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    .file-table th {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 2px solid var(--border);
      color: var(--text-dim);
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .file-table td {
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
    }

    .file-table tr:hover td {
      background: var(--surface2);
    }

    .type-tag {
      display: inline-block;
      padding: 1px 8px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 600;
    }

    .type-tag.ai { background: rgba(163, 113, 247, 0.2); color: var(--ai); }
    .type-tag.human { background: rgba(63, 185, 80, 0.2); color: var(--human); }
    .type-tag.mixed { background: rgba(210, 153, 34, 0.2); color: var(--mixed); }
    .type-tag.unknown { background: rgba(139, 148, 158, 0.2); color: var(--unknown); }

    .timeline-chart {
      width: 100%;
      height: 200px;
      position: relative;
    }

    .timeline-canvas {
      width: 100%;
      height: 100%;
    }

    .trace-list {
      max-height: 400px;
      overflow-y: auto;
    }

    .trace-item {
      display: grid;
      grid-template-columns: 70px 1fr 80px 100px;
      gap: 12px;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
      font-size: 13px;
      align-items: center;
    }

    .trace-item .time {
      color: var(--text-dim);
      font-size: 11px;
      font-family: monospace;
    }

    .trace-item .file {
      font-family: monospace;
      color: var(--accent);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .empty-state {
      text-align: center;
      padding: 60px 20px;
      color: var(--text-dim);
    }

    .empty-state h2 {
      font-size: 18px;
      margin-bottom: 8px;
      color: var(--text);
    }

    .empty-state p {
      font-size: 14px;
      max-width: 500px;
      margin: 0 auto;
    }

    .empty-state code {
      background: var(--surface2);
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 13px;
    }

    .search-input {
      background: var(--surface2);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 6px 12px;
      color: var(--text);
      font-size: 13px;
      width: 200px;
    }

    .search-input:focus {
      outline: none;
      border-color: var(--accent);
    }

    .tab-bar {
      display: flex;
      gap: 0;
      border-bottom: 1px solid var(--border);
      margin-bottom: 24px;
    }

    .tab {
      padding: 10px 20px;
      cursor: pointer;
      color: var(--text-dim);
      border-bottom: 2px solid transparent;
      font-size: 14px;
      transition: all 0.2s;
    }

    .tab:hover { color: var(--text); }
    .tab.active {
      color: var(--text);
      border-bottom-color: var(--accent);
    }

    .tab-content { display: none; }
    .tab-content.active { display: block; }

    .heatmap {
      display: grid;
      grid-template-columns: repeat(auto-fill, 14px);
      gap: 3px;
      padding: 8px 0;
    }

    .heatmap-cell {
      width: 14px;
      height: 14px;
      border-radius: 2px;
      background: var(--surface2);
    }

    .refresh-btn {
      background: var(--surface2);
      border: 1px solid var(--border);
      color: var(--text-dim);
      padding: 4px 12px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 12px;
    }

    .refresh-btn:hover {
      border-color: var(--accent);
      color: var(--text);
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>AI Code Trace</h1>
    <span class="badge">Agent Trace v0.1.0</span>
    <span class="spec-badge">agent-trace.dev</span>
  </div>

  <div class="container">
    ${stats.totalTraces === 0 ? `
    <div class="empty-state">
      <h2>No traces recorded yet</h2>
      <p>AI code traces will appear here once your AI coding tools start writing code.
         Make sure hooks are installed with <code>npx ai-code-trace init</code></p>
    </div>
    ` : `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="label">Total Traces</div>
        <div class="value">${stats.totalTraces.toLocaleString()}</div>
      </div>
      <div class="stat-card">
        <div class="label">Files Touched</div>
        <div class="value">${stats.totalFiles.toLocaleString()}</div>
      </div>
      <div class="stat-card">
        <div class="label">Lines Attributed</div>
        <div class="value">${stats.totalLinesAttributed.toLocaleString()}</div>
      </div>
      <div class="stat-card">
        <div class="label">AI Contribution</div>
        <div class="value">${aiPct}%</div>
        <div class="sub">${stats.byContributorType.ai} of ${totalContrib} contributions</div>
      </div>
    </div>

    <div class="tab-bar">
      <div class="tab active" data-tab="overview">Overview</div>
      <div class="tab" data-tab="files">Files</div>
      <div class="tab" data-tab="activity">Activity Log</div>
    </div>

    <div class="tab-content active" id="tab-overview">
      <div class="grid-2">
        <div class="panel">
          <div class="panel-header">Contributor Breakdown</div>
          <div class="panel-body">
            <div class="contributor-bar">
              ${totalContrib > 0 ? `
              <div style="width:${(stats.byContributorType.ai / totalContrib) * 100}%;background:var(--ai)" title="AI: ${stats.byContributorType.ai}"></div>
              <div style="width:${(stats.byContributorType.human / totalContrib) * 100}%;background:var(--human)" title="Human: ${stats.byContributorType.human}"></div>
              <div style="width:${(stats.byContributorType.mixed / totalContrib) * 100}%;background:var(--mixed)" title="Mixed: ${stats.byContributorType.mixed}"></div>
              <div style="width:${(stats.byContributorType.unknown / totalContrib) * 100}%;background:var(--unknown)" title="Unknown: ${stats.byContributorType.unknown}"></div>
              ` : ""}
            </div>
            <div class="legend">
              <div class="legend-item"><div class="legend-dot" style="background:var(--ai)"></div>AI (${stats.byContributorType.ai})</div>
              <div class="legend-item"><div class="legend-dot" style="background:var(--human)"></div>Human (${stats.byContributorType.human})</div>
              <div class="legend-item"><div class="legend-dot" style="background:var(--mixed)"></div>Mixed (${stats.byContributorType.mixed})</div>
              <div class="legend-item"><div class="legend-dot" style="background:var(--unknown)"></div>Unknown (${stats.byContributorType.unknown})</div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">Models Used</div>
          <div class="panel-body">
            ${modelEntries.length > 0 ? `
            <ul class="model-list">
              ${modelEntries.map(([model, count]) => `
              <li>
                <span style="font-family:monospace">${escapeHtml(model)}</span>
                <span class="count-badge">${count}</span>
              </li>`).join("")}
            </ul>
            ` : `<div style="color:var(--text-dim);font-size:13px">No model data recorded</div>`}
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="panel">
          <div class="panel-header">Tools</div>
          <div class="panel-body">
            ${toolEntries.length > 0 ? `
            <ul class="tool-list">
              ${toolEntries.map(([tool, count]) => `
              <li>
                <span>${escapeHtml(tool)}</span>
                <span class="count-badge">${count}</span>
              </li>`).join("")}
            </ul>
            ` : `<div style="color:var(--text-dim);font-size:13px">No tool data</div>`}
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">Activity Timeline</div>
          <div class="panel-body">
            <div class="timeline-chart">
              <canvas class="timeline-canvas" id="timelineCanvas"></canvas>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="tab-content" id="tab-files">
      <div class="panel">
        <div class="panel-header">
          <span>Files with AI Attribution</span>
          <input type="text" class="search-input" id="fileSearch" placeholder="Filter files...">
        </div>
        <div class="panel-body" style="padding:0">
          <table class="file-table">
            <thead>
              <tr>
                <th>File</th>
                <th>Traces</th>
                <th>Lines</th>
                <th>Types</th>
                <th>Models</th>
                <th>Last Modified</th>
              </tr>
            </thead>
            <tbody id="fileTableBody">
              ${fileEntries.map(([path, info]) => `
              <tr data-path="${escapeHtml(path)}">
                <td style="font-family:monospace;color:var(--accent)">${escapeHtml(path)}</td>
                <td>${info.traces}</td>
                <td>${info.lines}</td>
                <td>${info.contributorTypes.map((t) => `<span class="type-tag ${t}">${t}</span>`).join(" ")}</td>
                <td style="font-size:11px;font-family:monospace;color:var(--text-dim)">${info.models.map(escapeHtml).join(", ") || "-"}</td>
                <td style="font-size:11px;color:var(--text-dim)">${info.lastModified.slice(0, 16).replace("T", " ")}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="tab-content" id="tab-activity">
      <div class="panel">
        <div class="panel-header">
          <span>Recent Activity</span>
          <button class="refresh-btn" onclick="location.reload()">Refresh</button>
        </div>
        <div class="panel-body" style="padding:0 20px">
          <div class="trace-list">
            ${recentTraces.map((t) => `
            <div class="trace-item">
              <span class="time">${t.time.slice(11, 19)}</span>
              <span class="file" title="${escapeHtml(t.files)}">${escapeHtml(t.files)}</span>
              <span class="type-tag ${t.type}">${t.type}</span>
              <span style="font-size:11px;color:var(--text-dim)">${escapeHtml(t.tool)}</span>
            </div>`).join("")}
          </div>
        </div>
      </div>
    </div>
    `}
  </div>

  <script>
    // Tab switching
    document.querySelectorAll('.tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById('tab-' + tab.dataset.tab)?.classList.add('active');
      });
    });

    // File search
    const fileSearch = document.getElementById('fileSearch');
    if (fileSearch) {
      fileSearch.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase();
        document.querySelectorAll('#fileTableBody tr').forEach(row => {
          const path = row.getAttribute('data-path') || '';
          row.style.display = path.toLowerCase().includes(q) ? '' : 'none';
        });
      });
    }

    // Timeline chart
    const timeline = ${timelineJson};
    const canvas = document.getElementById('timelineCanvas');
    if (canvas && timeline.length > 0) {
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const padding = { top: 20, right: 20, bottom: 30, left: 40 };
      const chartW = w - padding.left - padding.right;
      const chartH = h - padding.top - padding.bottom;

      const maxCount = Math.max(...timeline.map(d => d.count), 1);
      const barW = Math.max(2, Math.min(20, chartW / timeline.length - 2));

      // Grid lines
      ctx.strokeStyle = '#30363d';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const y = padding.top + (chartH / 4) * i;
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(w - padding.right, y);
        ctx.stroke();

        ctx.fillStyle = '#8b949e';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(Math.round(maxCount * (1 - i / 4)).toString(), padding.left - 5, y + 3);
      }

      // Bars
      timeline.forEach((d, i) => {
        const x = padding.left + (i / timeline.length) * chartW;
        const aiH = (d.byType.ai / maxCount) * chartH;
        const mixH = (d.byType.mixed / maxCount) * chartH;
        const humH = (d.byType.human / maxCount) * chartH;
        const unkH = (d.byType.unknown / maxCount) * chartH;

        let y = padding.top + chartH;

        // Stack: ai, mixed, human, unknown
        ctx.fillStyle = '#a371f7';
        y -= aiH;
        ctx.fillRect(x, y, barW, aiH);

        ctx.fillStyle = '#d29922';
        y -= mixH;
        ctx.fillRect(x, y, barW, mixH);

        ctx.fillStyle = '#3fb950';
        y -= humH;
        ctx.fillRect(x, y, barW, humH);

        ctx.fillStyle = '#8b949e';
        y -= unkH;
        ctx.fillRect(x, y, barW, unkH);

        // Date labels (show some)
        if (timeline.length <= 14 || i % Math.ceil(timeline.length / 10) === 0) {
          ctx.fillStyle = '#8b949e';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(d.date.slice(5), x + barW / 2, h - 5);
        }
      });
    }
  </script>
</body>
</html>`;
}

export function startDashboard(port: number = 3000): http.Server {
  const root = getWorkspaceRoot();

  const server = http.createServer((_req, res) => {
    const url = _req.url ?? "/";

    if (url === "/api/traces") {
      const traces = readAllTraces(root);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(traces));
      return;
    }

    if (url === "/api/stats") {
      const traces = readAllTraces(root);
      const stats = computeStats(traces);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(stats));
      return;
    }

    // Serve dashboard HTML
    const traces = readAllTraces(root);
    const stats = computeStats(traces);
    const html = generateDashboardHtml(stats, traces);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  });

  server.listen(port, () => {
    console.log(`\n  AI Code Trace Dashboard`);
    console.log(`  -----------------------`);
    console.log(`  Local:   http://localhost:${port}`);
    console.log(`  Root:    ${root}`);
    console.log(`\n  Press Ctrl+C to stop\n`);
  });

  return server;
}
