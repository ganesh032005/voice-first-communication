// Minimal accessible SVG line chart (no dependencies).
import { esc } from './util.js';

export function lineChart({ points, min = 1, max = 5, label = 'Score', width = 640, height = 220, color = 'var(--primary)' }) {
  if (!points.length) return '<p class="muted">No sessions yet.</p>';
  const pad = { l: 34, r: 14, t: 14, b: 28 };
  const w = width - pad.l - pad.r, h = height - pad.t - pad.b;
  const x = (i) => pad.l + (points.length === 1 ? w / 2 : (i / (points.length - 1)) * w);
  const y = (v) => pad.t + h - ((v - min) / (max - min)) * h;
  const ticks = [];
  for (let v = min; v <= max; v += (max - min) / 4) ticks.push(Math.round(v * 10) / 10);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1).toFixed(1)},${pad.t + h} L${x(0).toFixed(1)},${pad.t + h} Z`;
  const every = Math.ceil(points.length / 8);
  return `
  <figure class="chart">
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)} over ${points.length} sessions, latest ${points[points.length - 1].value}">
      ${ticks.map((t) => `<line x1="${pad.l}" x2="${pad.l + w}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${pad.l - 8}" y="${y(t) + 4}" text-anchor="end" class="tick">${t}</text>`).join('')}
      <path d="${area}" fill="${color}" opacity="0.08"/>
      <path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.value)}" r="4.5" fill="var(--surface)" stroke="${color}" stroke-width="2.5"><title>${esc(p.label)}: ${p.value}</title></circle>`).join('')}
      ${points.map((p, i) => (i % every === 0 || i === points.length - 1) ? `<text x="${x(i)}" y="${height - 8}" text-anchor="middle" class="tick">${esc(p.short)}</text>` : '').join('')}
    </svg>
    <details class="chart-table"><summary>Show as table</summary>
      <table><thead><tr><th>Session</th><th>${esc(label)}</th></tr></thead>
      <tbody>${points.map((p) => `<tr><td>${esc(p.label)}</td><td>${p.value}</td></tr>`).join('')}</tbody></table>
    </details>
  </figure>`;
}
