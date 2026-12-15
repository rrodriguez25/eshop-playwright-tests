/**
 * Changes to the page `allure generate` writes. Allure 3 has no setting for a back button on a
 * test's page (its only way back is the small home icon in the breadcrumb), so the site builder
 * adds one to the generated index.html.
 */

export const BACK_BUTTON_ID = 'eshop-back-to-tests';

/** Allure's hash route for a test: `#<32-hex id>`, or `#<id>/<tab>` on one of its tabs. */
export const TEST_ROUTE = '^#[0-9a-f]{32}(/.*)?$';

const STYLE = `#${BACK_BUTTON_ID}{position:fixed;top:12px;left:16px;z-index:1000;display:inline-flex;align-items:center;gap:6px;
padding:6px 12px 6px 9px;border-radius:20px;border:1px solid rgba(127,127,127,.35);background:rgba(255,255,255,.92);color:#191919;
font:600 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-decoration:none;box-shadow:0 1px 3px rgba(0,0,0,.12)}
#${BACK_BUTTON_ID}:hover{background:#fff;border-color:rgba(127,127,127,.6)}
#${BACK_BUTTON_ID}[hidden]{display:none}
@media (max-width: 1100px){#${BACK_BUTTON_ID}{top:auto;bottom:16px}}
@media (prefers-color-scheme: dark){#${BACK_BUTTON_ID}{background:rgba(25,25,25,.92);color:#efefef}#${BACK_BUTTON_ID}:hover{background:#191919}}`;

// Links to the last list view the reader was on (its filters and tab), or the results tree when
// the test was opened straight from a link, such as the run summary's.
const SCRIPT = `(function () {
  var route = new RegExp(${JSON.stringify(TEST_ROUTE)});
  var back = '#results';
  var link = document.createElement('a');
  link.id = ${JSON.stringify(BACK_BUTTON_ID)};
  link.setAttribute('aria-label', 'Back to all tests');
  link.title = 'Back to all tests';
  link.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>All tests';
  function update() {
    var onTest = route.test(location.hash);
    if (!onTest && location.hash) back = location.hash;
    link.href = back;
    link.hidden = !onTest;
  }
  window.addEventListener('hashchange', update);
  document.body.appendChild(link);
  update();
})();`;

const MARKER = `<!-- ${BACK_BUTTON_ID} -->`;

export function addBackButton(html: string): string {
  if (html.includes(MARKER)) return html;
  const end = html.lastIndexOf('</body>');
  if (end === -1) throw new Error('Allure index.html has no </body>: its layout changed, so the back button was not added');
  return `${html.slice(0, end)}${MARKER}<style>${STYLE}</style><script>${SCRIPT}</script>\n${html.slice(end)}`;
}
