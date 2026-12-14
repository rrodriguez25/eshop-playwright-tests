/**
 * Shared pieces of the report pages: escaping, one stylesheet, the tab bar. Every page is a single
 * static HTML file with its data inlined; nothing is loaded from the network.
 */

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface Tab {
  label: string;
  href: string;
  current?: boolean;
  external?: boolean;
}

/** Colours: text inks and status colours. Status always comes with a word, never alone. */
export const COLORS = {
  ink: '#191919',
  inkSoft: '#666666',
  line: '#e4e4e4',
  plane: '#f6f7f8',
  surface: '#ffffff',
  go: '#2e7d32',
  noGo: '#c62828',
  amber: '#b26a00',
  grey: '#616161',
  // Chart marks (validated categorical and status steps).
  pass: '#0aac23',
  fail: '#dc3c3d',
  knownBug: '#6a4ce2',
  skipped: '#c4c4c4',
  series: ['#257de0', '#f47230', '#00b894'],
} as const;

const STYLE = `
*{box-sizing:border-box;min-width:0}
body{margin:0;background:${COLORS.plane};color:${COLORS.ink};font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:#1757ac}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:0 0 10px}h3{font-size:14px;margin:0 0 6px}
.tabs{display:flex;gap:4px;flex-wrap:wrap;background:${COLORS.surface};border-bottom:1px solid ${COLORS.line};padding:0 24px}
.tabs a{padding:12px 14px;text-decoration:none;color:${COLORS.inkSoft};border-bottom:3px solid transparent}
.tabs a[aria-current=page]{color:${COLORS.ink};border-color:${COLORS.ink};font-weight:600}
main{max-width:1280px;margin:0 auto;padding:20px 24px 48px;display:grid;gap:16px}
.card{background:${COLORS.surface};border:1px solid ${COLORS.line};border-radius:10px;padding:16px}
.grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:16px}
.muted{color:${COLORS.inkSoft}}.small{font-size:13px}
.header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px;align-items:flex-start}
.header>div:first-child{flex:1 1 480px}
.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:2px 18px;font-size:13px;color:${COLORS.inkSoft}}
.meta b{color:${COLORS.ink};font-weight:600}
.banner{border-radius:10px;padding:14px 18px;color:#fff;min-width:260px}
.banner .verdict{font-size:26px;font-weight:700;line-height:1.1}
.banner.go{background:${COLORS.go}}.banner.no-go{background:${COLORS.noGo}}.banner.incomplete{background:${COLORS.grey}}
.banner ul{margin:6px 0 0;padding-left:18px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}
.kpi{background:${COLORS.surface};border:1px solid ${COLORS.line};border-radius:10px;padding:12px 14px}
.kpi .n{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums}
.kpi .l{font-size:13px;color:${COLORS.inkSoft}}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid ${COLORS.line};vertical-align:top}
th{font-size:12px;color:${COLORS.inkSoft};font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.bar{height:8px;border-radius:4px;background:${COLORS.line};overflow:hidden}
.bar span{display:block;height:100%;border-radius:4px;background:${COLORS.series[0]}}
.pill{display:inline-block;padding:2px 8px;border-radius:20px;font-size:12px;font-weight:600;color:#fff}
.pill.high{background:${COLORS.go}}.pill.moderate{background:${COLORS.amber}}.pill.low{background:${COLORS.noGo}}.pill.none{background:${COLORS.grey}}
.filters{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.filters button{font:inherit;font-size:13px;padding:5px 12px;border-radius:20px;border:1px solid ${COLORS.line};background:${COLORS.surface};cursor:pointer}
.filters button[aria-pressed=true]{background:${COLORS.ink};color:#fff;border-color:${COLORS.ink}}
details>summary{cursor:pointer}
.evidence{display:grid;gap:8px;padding:8px 0 4px}
.evidence pre{white-space:pre-wrap;overflow-wrap:anywhere;background:${COLORS.plane};padding:10px;border-radius:6px;font-size:12px;margin:0;max-height:320px;overflow:auto}
.evidence img{max-width:100%;border:1px solid ${COLORS.line};border-radius:6px}
.legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;color:${COLORS.inkSoft}}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.placeholder{color:${COLORS.inkSoft};font-style:italic}
`;

export function renderLayout(input: { title: string; tabs: Tab[]; body: string; script?: string }): string {
  const tabs = input.tabs.map((tab) => {
    const current = tab.current ? ' aria-current="page"' : '';
    const external = tab.external ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${escapeHtml(tab.href)}"${current}${external}>${escapeHtml(tab.label)}</a>`;
  }).join('');
  const script = input.script ? `<script>${input.script}</script>` : '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)}</title><style>${STYLE}</style></head>
<body><nav class="tabs" aria-label="Report">${tabs}</nav><main>${input.body}</main>${script}</body></html>
`;
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h > 0 ? `${h}h` : '', h > 0 || m > 0 ? `${m}m` : '', `${s}s`].filter(Boolean).join(' ');
}
