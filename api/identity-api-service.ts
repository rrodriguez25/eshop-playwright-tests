import type { APIRequestContext, APIResponse } from '@playwright/test';

/** A field of Identity's login form a user fills in: its label and input type. */
export interface LoginFormField {
  label: string;
  type: string;
}

/** Identity's login form as `GET /Account/Login` serves it. */
export interface LoginForm {
  /** The fields a user sees, each by its label; hidden fields are left out. */
  fields: LoginFormField[];
  /** The text of each button in the form. */
  buttons: string[];
  /** The return address Identity wrote into the form's hidden field. */
  returnUrl: string;
  /** The anti-forgery token Identity wrote into the form, which a post must send back. */
  antiforgeryToken: string;
}

/** What to post to Identity's login form. Leave a value empty to send it empty. */
export interface LoginFields {
  username: string;
  password: string;
  /** Defaults to the one the form carries. */
  returnUrl?: string;
  /** Leave the form's anti-forgery token out of the post. */
  withoutAntiforgeryToken?: boolean;
}

/** What Identity answered a posted login with. */
export interface LoginOutcome {
  status: number;
  /** Where a redirect sends the browser, resolved; absent when the answer isn't a redirect. */
  location?: string;
  /** The messages the form's error summary lists, in order; empty when it shows none. */
  errors: string[];
}

/**
 * Identity's login form. eShop `src/Identity.API/Views/Account/Login.cshtml`, posted to
 * `AccountController.Login` (`Quickstart/Account/AccountController.cs:59-140`) as
 * `LoginInputModel` (`LoginInputModel.cs`) plus the button pressed.
 */
const LOGIN_PATH = '/Account/Login';
const LOGIN_FIELD = {
  username: 'Username',
  password: 'Password',
  rememberLogin: 'RememberLogin',
  returnUrl: 'ReturnUrl',
  antiforgeryToken: '__RequestVerificationToken',
  button: 'button',
} as const;
/** The Login button's value; any other value is read as Cancel (`AccountController.cs:67`). */
const LOGIN_BUTTON_VALUE = 'login';

/** What Identity answered with one of its pages, read as far as the tests need. */
export interface IdentityPageAnswer {
  status: number;
  /** The text of the page's first `<h1>`, tags dropped and whitespace collapsed; absent when it has none. */
  heading?: string;
}

/**
 * Identity's logout address (`AccountController.cs:146-194`). GET signs out at once, since eShop
 * shows no logout prompt (`AccountOptions.cs:12`); POST is the prompt's form, which needs a form's
 * anti-forgery token (`[ValidateAntiForgeryToken]`, :166). Both answer with the logged-out page.
 */
const LOGOUT_PATH = '/Account/Logout';
const LOGOUT_FIELD = { logoutId: 'logoutId', antiforgeryToken: LOGIN_FIELD.antiforgeryToken } as const;

/** Identity's grants page, which only a user signed in to Identity can open (`GrantsController.cs:10`, `[Authorize]`). */
const GRANTS_PATH = '/grants';

/**
 * Identity's own pages over HTTP, the way a browser posts them, for tests of what Identity answers.
 * Logging a user in for other tests is the `identity` fixture's job, not this service's.
 *
 * The login form's field names and HTML reading repeat those in `auth/identity-client.ts`. The
 * layers allow no module both could share: `api/` may import only `APIRequestContext`, `auth/`
 * only `@playwright/test` and Node built-ins, and `IdentityClient` keeps its form handling
 * private. Change both when Identity's login form changes.
 *
 * Every endpoint here is outside any OpenAPI document: Identity publishes none (eShop
 * `src/Identity.API` adds no OpenAPI), so nothing is contract-checked. Each method checks the
 * status it relies on and reads the HTML it needs (docs/api-contract-testing.md, Exceptions).
 *
 * Its request context keeps Identity's cookies from one call to the next, as a browser does: the
 * anti-forgery cookie the form sets, and the sign-in a successful login sets. The `identityApi`
 * fixture gives each test a context of its own that starts with no cookies.
 */
export class IdentityApiService {
  constructor(
    private readonly request: APIRequestContext,
    private readonly baseUrl: string,
  ) {}

  /** Opens the login form, with `returnUrl` when given. Throws unless Identity serves the form. */
  async openLoginForm(returnUrl?: string): Promise<LoginForm> {
    const response = await this.request.get(`${this.baseUrl}${LOGIN_PATH}`, {
      params: returnUrl === undefined ? {} : { [LOGIN_FIELD.returnUrl]: returnUrl },
    });
    const html = await response.text();
    const inputs = readInputs(html);
    const antiforgeryToken = inputs.find(input => input.name === LOGIN_FIELD.antiforgeryToken)?.value;
    const formReturnUrl = inputs.find(input => input.name === LOGIN_FIELD.returnUrl)?.value;
    if (response.status() !== 200 || antiforgeryToken === undefined || formReturnUrl === undefined) {
      throw new Error(`GET ${LOGIN_PATH} -> ${response.status()}, expected 200 with Identity's login form (its ReturnUrl and anti-forgery token)`);
    }
    const labels = readLabels(html);
    const fields = inputs.flatMap(input => {
      const label = input.id === undefined ? undefined : labels.get(input.id);
      return input.type === 'hidden' || label === undefined ? [] : [{ label, type: input.type }];
    });
    return { fields, buttons: readButtons(html), returnUrl: formReturnUrl, antiforgeryToken };
  }

  /**
   * Posts the login form opened with `openLoginForm`, pressing Login, with 'Remember me' unticked.
   * Returns Identity's answer without following a redirect, whatever its status.
   */
  async submitLogin(form: LoginForm, fields: LoginFields): Promise<LoginOutcome> {
    const response = await this.request.post(`${this.baseUrl}${LOGIN_PATH}`, {
      maxRedirects: 0,
      form: {
        [LOGIN_FIELD.username]: fields.username,
        [LOGIN_FIELD.password]: fields.password,
        [LOGIN_FIELD.rememberLogin]: 'false',
        [LOGIN_FIELD.returnUrl]: fields.returnUrl ?? form.returnUrl,
        [LOGIN_FIELD.button]: LOGIN_BUTTON_VALUE,
        ...(fields.withoutAntiforgeryToken ? {} : { [LOGIN_FIELD.antiforgeryToken]: form.antiforgeryToken }),
      },
    });
    const location = response.headers()['location'];
    return {
      status: response.status(),
      ...(location === undefined ? {} : { location: new URL(location, response.url()).toString() }),
      errors: response.status() === 200 ? readErrorSummary(await response.text()) : [],
    };
  }

  /**
   * Opens Identity's logout address. Returns its answer without following a redirect, whatever its
   * status. Outside any OpenAPI document (Identity publishes none), so not contract-checked.
   */
  async openLogout(): Promise<IdentityPageAnswer> {
    const response = await this.request.get(`${this.baseUrl}${LOGOUT_PATH}`, { maxRedirects: 0 });
    return readPageAnswer(response);
  }

  /**
   * Posts Identity's logout form with no logout id, as its confirmation page would, sending
   * `antiforgeryToken` as the form's token when given (take it from a form opened in this context,
   * such as `openLoginForm()`). Returns the answer without following a redirect, whatever its status.
   * Outside any OpenAPI document (Identity publishes none), so not contract-checked.
   */
  async submitLogout(antiforgeryToken?: string): Promise<IdentityPageAnswer> {
    const response = await this.request.post(`${this.baseUrl}${LOGOUT_PATH}`, {
      maxRedirects: 0,
      form: {
        [LOGOUT_FIELD.logoutId]: '',
        ...(antiforgeryToken === undefined ? {} : { [LOGOUT_FIELD.antiforgeryToken]: antiforgeryToken }),
      },
    });
    return readPageAnswer(response);
  }

  /**
   * Whether this context is signed in to Identity, asked of Identity itself: the grants page opens
   * (200) for a signed-in user and sends anyone else to the login form (302).
   */
  async isSignedIn(): Promise<boolean> {
    const response = await this.request.get(`${this.baseUrl}${GRANTS_PATH}`, { maxRedirects: 0 });
    if (response.status() === 200) return true;
    if (isRedirectTo(response, LOGIN_PATH)) return false;
    throw new Error(`GET ${GRANTS_PATH} -> ${response.status()}, expected 200 (signed in) or a redirect to ${LOGIN_PATH} (not signed in)`);
  }
}

type Input = { name?: string; id?: string; type: string; value?: string };

function isRedirectTo(response: APIResponse, path: string): boolean {
  const location = response.headers()['location'];
  return response.status() >= 300 && response.status() < 400 && location !== undefined
    && new URL(location, response.url()).pathname.toLowerCase() === path.toLowerCase();
}

async function readPageAnswer(response: APIResponse): Promise<IdentityPageAnswer> {
  const html = await response.text();
  const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  return { status: response.status(), ...(heading === undefined ? {} : { heading: textOf(heading) }) };
}

/** Every `<input>` in the page. An input without a `type` is a text box, as in a browser. */
function readInputs(html: string): Input[] {
  return [...html.matchAll(/<input\b([^>]*)>/gi)].map(([, attributes = '']) => {
    const name = readAttribute(attributes, 'name');
    const id = readAttribute(attributes, 'id');
    const value = readAttribute(attributes, 'value');
    return {
      type: (readAttribute(attributes, 'type') ?? 'text').toLowerCase(),
      ...(name === undefined ? {} : { name }),
      ...(id === undefined ? {} : { id }),
      ...(value === undefined ? {} : { value }),
    };
  });
}

/** Each `<label for>`'s text, by the id it names. */
function readLabels(html: string): Map<string, string> {
  const labels = new Map<string, string>();
  for (const [, attributes = '', text = ''] of html.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/gi)) {
    const target = readAttribute(attributes, 'for');
    if (target !== undefined) labels.set(target, textOf(text));
  }
  return labels;
}

function readButtons(html: string): string[] {
  return [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)].map(([, text = '']) => textOf(text));
}

/**
 * The items of the error summary above the fields (`Views/Shared/_ValidationSummary.cshtml`), which
 * ASP.NET renders as a list in an element with the class `validation-summary-errors`.
 */
function readErrorSummary(html: string): string[] {
  const summary = /class="[^"]*\bvalidation-summary-errors\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/i.exec(html)?.[1];
  if (summary === undefined) return [];
  return [...summary.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(([, text = '']) => textOf(text));
}

function readAttribute(attributes: string, name: string): string | undefined {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attributes);
  const raw = match?.[1] ?? match?.[2];
  return raw === undefined ? undefined : decodeEntities(raw);
}

/** An element's text: tags dropped, entities decoded, whitespace collapsed. */
function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));
    return named[code.toLowerCase()] ?? entity;
  });
}
