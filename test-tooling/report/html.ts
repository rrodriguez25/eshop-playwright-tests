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

/** Verdict and status colours, the same in both themes: white text sits on them. */
export const COLORS = {
  go: '#2e7d32',
  noGo: '#c62828',
  amber: '#b26a00',
  grey: '#616161',
  blue: '#1565c0',
} as const;

/**
 * Each theme's colours, as CSS variables the stylesheet and the charts use. Chart steps are the
 * validated categorical and status steps for each surface (light #ffffff, dark #191919); status
 * marks always come with a word in a legend, never colour alone.
 */
const THEMES = {
  light: {
    ink: '#191919', 'ink-soft': '#666666', line: '#e4e4e4', plane: '#f6f7f8', surface: '#ffffff', link: '#1757ac',
    pass: '#0aac23', fail: '#dc3c3d', 'known-bug': '#6a4ce2', skipped: '#c4c4c4',
    s1: '#257de0', s2: '#f47230', s3: '#00b894',
  },
  dark: {
    ink: '#efefef', 'ink-soft': '#9c9c9c', line: '#383838', plane: '#0b0b0b', surface: '#191919', link: '#84b9f3',
    pass: '#0aac23', fail: '#dc3c3d', 'known-bug': '#9887ef', skipped: '#5e5e5e',
    s1: '#338ced', s2: '#e76624', s3: '#00a888',
  },
} as const;

const vars = (theme: keyof typeof THEMES) => Object.entries(THEMES[theme]).map(([name, value]) => `--${name}:${value}`).join(';');

/** A chart colour, as a CSS variable name: `var(--pass)` follows the theme. */
export const chartColor = {
  pass: 'var(--pass)', fail: 'var(--fail)', knownBug: 'var(--known-bug)', skipped: 'var(--skipped)',
  ink: 'var(--ink)', inkSoft: 'var(--ink-soft)', line: 'var(--line)', surface: 'var(--surface)',
  series: ['var(--s1)', 'var(--s2)', 'var(--s3)'],
} as const;

// The system's preference unless the reader picked one with the toggle (data-theme on <html>).
const STYLE = `
:root{${vars('light')};color-scheme:light}
:root[data-theme="dark"]{${vars('dark')};color-scheme:dark}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${vars('dark')};color-scheme:dark}}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--plane);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--link)}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:0 0 10px}h3{font-size:14px;margin:0 0 6px}
.tabs{display:flex;gap:4px;flex-wrap:wrap;align-items:center;background:var(--surface);border-bottom:1px solid var(--line);padding:0 24px}
.tabs a{padding:12px 14px;text-decoration:none;color:var(--ink-soft);border-bottom:3px solid transparent}
.tabs a[aria-current=page]{color:var(--ink);border-color:var(--ink);font-weight:600}
#theme-toggle{margin-left:auto;font:inherit;font-size:13px;padding:5px 12px;border-radius:20px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer}
main{max-width:1280px;margin:0 auto;padding:20px 24px 48px;display:grid;gap:16px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px}
.grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:16px}
.muted{color:var(--ink-soft)}.small{font-size:13px}
.header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px;align-items:flex-start}
.header>div:first-child{flex:1 1 480px}
.meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px 18px;font-size:13px;color:var(--ink-soft)}
.meta b{color:var(--ink);font-weight:600}
@media (max-width: 640px){.meta{grid-template-columns:1fr}}
.notes{margin:4px 0 0;padding-left:18px}.notes li{margin:2px 0}
.banner{border-radius:10px;padding:14px 18px;color:#fff;min-width:240px}
.banner .verdict{font-size:26px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}
.banner.ready{background:${COLORS.go}}.banner.blocked{background:${COLORS.noGo}}.banner.incomplete{background:${COLORS.grey}}
.banner ul{margin:6px 0 0;padding-left:18px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}
.kpi{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.kpi .n{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums}
.kpi .l{font-size:13px;color:var(--ink-soft)}
.kpi .sub{font-size:12px;color:var(--ink-soft);margin-top:2px}
.kpi .t{font-size:16px;font-weight:600;color:var(--ink);margin-bottom:2px}
.coverage-tiles{grid-template-columns:2fr 1fr 1fr}
.coverage-tiles .kpi:not(.lead) .n{font-size:20px}
.kpi.lead .n{font-size:34px}
@media (max-width:720px){.coverage-tiles{grid-template-columns:1fr}}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;color:var(--ink-soft);font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
td.num .muted{display:inline-block;min-width:3.3em}
.bar{height:8px;border-radius:4px;background:var(--line);overflow:hidden}
.bar span{display:block;height:100%;border-radius:4px;background:var(--s1)}
.pill{display:inline-block;padding:2px 8px;border-radius:20px;font-size:12px;font-weight:600;color:#fff}
.pill.high{background:${COLORS.go}}.pill.moderate{background:${COLORS.amber}}.pill.low{background:${COLORS.noGo}}.pill.none{background:${COLORS.grey}}
.pill.ready{background:${COLORS.go}}.pill.blocked{background:${COLORS.noGo}}.pill.incomplete{background:${COLORS.grey}}
.filters{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.filters button{font:inherit;font-size:13px;padding:5px 12px;border-radius:20px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer}
.filters button[aria-pressed=true]{background:var(--ink);color:var(--surface);border-color:var(--ink)}
.table-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.table-tools input,.table-tools select{font:inherit;font-size:13px;padding:5px 10px;border-radius:6px;border:1px solid var(--line);background:var(--surface);color:var(--ink)}
.table-tools input[type=search]{min-width:240px}
.multi-menu input{margin:0}
.multi{position:relative;font-size:13px}
.multi>summary{list-style:none;padding:5px 28px 5px 10px;border-radius:6px;border:1px solid var(--line);background:var(--surface);color:var(--ink);position:relative;white-space:nowrap}
.multi>summary::-webkit-details-marker{display:none}
.multi>summary::after{content:"▾";position:absolute;right:10px;color:var(--ink-soft)}
.multi-menu{position:absolute;z-index:5;top:calc(100% + 4px);left:0;min-width:180px;max-height:320px;overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:6px;box-shadow:0 4px 14px rgba(0,0,0,.15)}
.multi-menu label{display:flex;gap:8px;align-items:center;padding:4px 6px;border-radius:4px;cursor:pointer;white-space:nowrap}
.multi-menu label:hover{background:var(--plane)}
th button[data-sort]{font:inherit;font-weight:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
th[aria-sort=ascending] button::after{content:" ▲"}th[aria-sort=descending] button::after{content:" ▼"}
details>summary{cursor:pointer}
.evidence{display:grid;gap:8px;padding:8px 0 4px}
.evidence pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--plane);padding:10px;border-radius:6px;font-size:12px;margin:0;max-height:320px;overflow:auto}
.evidence img{max-width:100%;border:1px solid var(--line);border-radius:6px}
.legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;color:var(--ink-soft)}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.series-toggle{cursor:pointer;user-select:none}
.series-toggle input{margin:0 6px 0 0;vertical-align:-2px}
.series-toggle i{width:14px}
.placeholder{color:var(--ink-soft);font-style:italic}
.nowrap{white-space:nowrap}
table.bugs td.bug{min-width:260px;width:100%}
.clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
details[open]>summary .clamp{display:block;-webkit-line-clamp:none}
table.bugs th{white-space:nowrap}
table.bugs summary{list-style:none;display:flex;gap:6px}table.bugs summary::-webkit-details-marker{display:none}
table.bugs summary::before{content:"▸";flex:none;color:var(--ink-soft)}table.bugs details[open]>summary::before{content:"▾"}
table.bugs .pill.status-open{background:${COLORS.noGo}}table.bugs .pill.status-fixed{background:${COLORS.go}}table.bugs .pill.status-obsolete{background:${COLORS.grey}}
table.bugs tr.status-open>td:first-child{box-shadow:inset 4px 0 0 ${COLORS.noGo}}table.bugs tr.status-fixed>td:first-child{box-shadow:inset 4px 0 0 ${COLORS.go}}table.bugs tr.status-obsolete>td:first-child{box-shadow:inset 4px 0 0 ${COLORS.grey}}
table.bugs td:first-child{padding-left:14px}
table.bugs td.priority.high{--c:${COLORS.noGo}}table.bugs td.priority.medium{--c:${COLORS.amber}}table.bugs td.priority.low{--c:${COLORS.blue}}
svg.arrow{color:var(--c);vertical-align:-2px;margin-right:4px}
.filters button.chip[aria-pressed=true] svg.arrow{color:#fff}
.filters button.chip{--c:var(--ink);border-color:var(--c);color:var(--ink);font-weight:600}
.filters button.chip .n{display:inline-block;min-width:1.6em;margin-left:4px;padding:0 6px;border-radius:10px;background:var(--c);color:#fff;font-size:12px;text-align:center}
.filters button.chip.all .n{color:var(--surface)}
.filters button.chip.high{--c:${COLORS.noGo}}.filters button.chip.medium{--c:${COLORS.amber}}.filters button.chip.low{--c:${COLORS.blue}}
.filters button.chip[aria-pressed=true]{background:var(--c);color:#fff;border-color:var(--c)}
.filters button.chip[aria-pressed=true] .n{background:#fff;color:var(--c)}
.filters button.chip.all[aria-pressed=true]{color:var(--surface)}.filters button.chip.all[aria-pressed=true] .n{background:var(--surface);color:var(--ink)}
a.kpi{text-decoration:none;color:inherit}a.kpi:hover{border-color:var(--ink-soft)}
.kpi.alert{border-color:${COLORS.noGo}}.kpi.alert .n{color:${COLORS.noGo}}
table.flows th.status,table.flows td.status{text-align:right;white-space:nowrap;width:1%}
table.flows td:first-child{white-space:nowrap;font-weight:600}table.flows td.behaviour{color:var(--ink-soft);font-size:13px}
.paths-head{display:flex;align-items:center;gap:28px;margin:4px 0 12px}
.paths-stat .n{font-size:34px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}.paths-stat .l{color:var(--ink-soft)}
.paths-facts{list-style:none;margin:0;padding:0;display:grid;gap:2px;color:var(--ink-soft)}
.risks{margin-top:16px}.risks h3{font-size:15px;margin:0 0 8px}
details.risk{border:1px solid var(--line);border-left:4px solid ${COLORS.noGo};border-radius:8px;padding:8px 12px;margin-bottom:8px}
details.risk>summary{cursor:pointer;font-weight:600}details.risk>p{margin:8px 0 0}
.trend-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:16px}
.trend-grid .pts{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}
.trend-grid .small{font-variant-numeric:tabular-nums}
`;

/** Runs in <head>, before the body paints, so a page in dark mode never flashes light. */
const THEME_HEAD_SCRIPT = `try{var t=localStorage.getItem('report-theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

const THEME_TOGGLE_SCRIPT = `
(function () {
  var button = document.getElementById('theme-toggle');
  var root = document.documentElement;
  function current() {
    var chosen = root.getAttribute('data-theme');
    if (chosen === 'dark' || chosen === 'light') return chosen;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function label() {
    var dark = current() === 'dark';
    button.textContent = dark ? '☀ Light mode' : '☾ Dark mode';
    button.setAttribute('aria-pressed', String(dark));
  }
  button.addEventListener('click', function () {
    var next = current() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('report-theme', next); } catch (e) {}
    label();
  });
  label();
})();`;

export function renderLayout(input: { title: string; tabs: Tab[]; body: string; script?: string }): string {
  const tabs = input.tabs.map((tab) => {
    const current = tab.current ? ' aria-current="page"' : '';
    const external = tab.external ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${escapeHtml(tab.href)}"${current}${external}>${escapeHtml(tab.label)}</a>`;
  }).join('');
  const toggle = '<button type="button" id="theme-toggle" aria-pressed="false">☾ Dark mode</button>';
  const script = `<script>${THEME_TOGGLE_SCRIPT}${input.script ?? ''}</script>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)}</title><script>${THEME_HEAD_SCRIPT}</script><style>${STYLE}</style></head>
<body><nav class="tabs" aria-label="Report">${tabs}${toggle}</nav><main>${input.body}</main>${script}</body></html>
`;
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h > 0 ? `${h}h` : '', h > 0 || m > 0 ? `${m}m` : '', `${s}s`].filter(Boolean).join(' ');
}
