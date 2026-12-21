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
  /** Tick 'Remember me'. Unticked by default. */
  rememberLogin?: boolean;
}

/** What Identity answered a posted login with. */
export interface LoginOutcome {
  status: number;
  /** Where a redirect sends the browser, resolved; absent when the answer isn't a redirect. */
  location?: string;
  /** The Identity page a redirect sends the browser to, when it is the grants page or the login form. */
  landsOn?: IdentityLanding;
  /** The messages the form's error summary lists, in order; empty when it shows none. */
  errors: string[];
}

/** The Identity pages a redirect is told apart by. */
export type IdentityLanding = 'grants page' | 'login form';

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

/**
 * ASP.NET Identity's sign-in cookie (from `AddIdentity`, `Program.cs:14`), which 'Remember me'
 * makes persistent (`PasswordSignInAsync`'s `isPersistent`, `AccountController.cs:95`).
 * helpers/ui/login.ts uses it too, so the name lives in one place.
 */
export const IDENTITY_APPLICATION_COOKIE = '.AspNetCore.Identity.Application';

/** Identity's grants page, which only a user signed in to Identity can open (`GrantsController.cs:10`, `[Authorize]`). */
const GRANTS_PATH = '/grants';
/**
 * Where each app's 'Revoke Access' form on the grants page posts (`Views/Grants/Index.cshtml:35-38`,
 * `GrantsController.Revoke`, :41-49): the app's client id and the form's anti-forgery token.
 */
const REVOKE_PATH = '/Grants/Revoke';
const REVOKE_FIELD = { clientId: 'clientId', antiforgeryToken: LOGIN_FIELD.antiforgeryToken } as const;

/** One app the grants page lists (`Views/Grants/Index.cshtml:21-84`, built in `GrantsController.cs:51-84`). */
export interface ListedGrant {
  /** The client id its 'Revoke Access' form posts. */
  clientId: string;
  /** The app's name as the card's title shows it. */
  appName: string;
  /** The items under 'Identity Grants': display names of the identity resources it may use. */
  identityGrants: string[];
  /** The items under 'API Grants': display names of the API scopes it may use. */
  apiGrants: string[];
}

/** Identity's grants page as a signed-in user gets it. */
export interface GrantsPage {
  /** The apps listed, in page order; empty when the page says no app has access. */
  grants: ListedGrant[];
  /** The anti-forgery token the page's revoke forms carry; absent when no app is listed, so no form is rendered. */
  antiforgeryToken?: string;
  /** The message shown when no app is listed (`Views/Grants/Index.cshtml:9-18`); absent when apps are listed. */
  noAppsMessage?: string;
}

/** What Identity answered a request with, read for where it sends the browser: a posted revoke, or the grants page asked for. */
export interface RedirectOutcome {
  status: number;
  /** Where a redirect sends the browser, resolved; absent when the answer isn't a redirect. */
  location?: string;
  /** The Identity page a redirect sends the browser to, when it is the grants page or the login form. */
  landsOn?: IdentityLanding;
  /** The return address a redirect to the login form carries, for `openLoginForm()`; absent on any other answer. */
  returnUrl?: string;
}

/** Identity's OAuth authorize endpoint (Duende IdentityServer's default path), where an app's sign-in request starts. */
const AUTHORIZE_PATH = '/connect/authorize';
/** Redirects followed on Identity's own origin before giving up: an error or the login form is one hop away. */
const MAX_SIGN_IN_HOPS = 5;

/** A sign-in request an app sends to Identity's authorize endpoint, with an optional PKCE code challenge. */
export interface SignInRequest {
  clientId: string;
  responseType: 'code' | 'token';
  /** Space-separated scopes, such as `openid profile`. */
  scope: string;
  redirectUri: string;
  /** A PKCE code challenge, sent with the S256 method; left out when absent. */
  codeChallenge?: string;
}

/** An app eShop's Identity registers, by the name the tests use (`src/Identity.API/Configuration/Config.cs:40-189`). */
export type IdentityApp = 'webApp' | 'orderingSwaggerUi' | 'mobileApp';

/** Where eShop runs the apps whose registered addresses depend on it. */
export interface IdentityAppAddresses {
  /** The web app's base URL; Identity registers `{WebAppClient}/signin-oidc` for it (`Config.cs:91-94`). */
  webAppUrl: string;
  /** The Ordering API's Swagger UI client as the suite already gets tokens from it (`config/token-clients.ts`). */
  orderingSwaggerUi: { clientId: string; scope: string; redirectUri: string };
}

/**
 * eShop's mobile app (`maui`): its return address is Identity's `MauiCallback` setting
 * (`src/Identity.API/appsettings.json:8`, which the AppHost doesn't override), and it must send a
 * PKCE code challenge (`Config.cs:44-75`). The scopes are some of those it may ask for.
 */
const MOBILE_APP_SIGN_IN: SignInRequest = { clientId: 'maui', responseType: 'code', scope: 'openid profile orders', redirectUri: 'maui://authcallback' };

/** Identity's error page (`Quickstart/Home/HomeController.cs:39-57`), which anyone may open (`[AllowAnonymous]`, :7). */
const ERROR_PATH = '/home/error';

/** What Identity's error page showed. */
export interface ErrorPageAnswer {
  status: number;
  /** The text of the page's `<main>`, tags dropped and whitespace collapsed: everything the page shows between header and footer. */
  content: string;
}

/** Identity's OAuth token endpoint (Duende IdentityServer's default path), where an app trades a grant for a token. */
const TOKEN_PATH = '/connect/token';

/** A token request an app sends to Identity's token endpoint for itself, with no user behind it. */
export interface TokenRequest {
  clientId: string;
  /** The app's secret, sent in the form; left out when absent. */
  clientSecret?: string;
  grantType: 'client_credentials';
}

/** What Identity answered a token request with. */
export interface TokenAnswer {
  status: number;
  /** The OAuth error code in the JSON body, such as `invalid_client`; absent when the body names none. */
  error?: string;
  /** Whether the body carries an access token. */
  tokenIssued: boolean;
}

/** What Identity answered a sign-in request with, after following its redirects on its own origin. */
export interface SignInAnswer {
  /** Status of the last answer, on Identity's origin. */
  status: number;
  /** The page's first `<h1>`, as `IdentityPageAnswer.heading`: 'Login' on the login form, 'Error' on the error page. */
  heading?: string;
  /** The error code Identity's error page names, such as `unauthorized_client`; absent on other pages. */
  error?: string;
  /** The description under the error code, which Identity shows in Development; absent when none. */
  errorDescription?: string;
  /** A redirect off Identity's origin, such as back to the app, resolved and not followed; absent when none. */
  redirectedOffIdentity?: string;
}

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
    private readonly apps: IdentityAppAddresses,
  ) {}

  /**
   * The sign-in request `app` sends as Identity registers it: its client id, a response type and
   * scopes it may use, and its registered return address. Change one field to make a request
   * Identity must refuse.
   */
  signInRequest(app: IdentityApp): SignInRequest {
    switch (app) {
      case 'webApp':
        return { clientId: 'webapp', responseType: 'code', scope: 'openid profile', redirectUri: new URL('/signin-oidc', this.apps.webAppUrl).toString() };
      case 'orderingSwaggerUi': {
        const { clientId, scope, redirectUri } = this.apps.orderingSwaggerUi;
        return { clientId, responseType: 'token', scope, redirectUri };
      }
      case 'mobileApp':
        return { ...MOBILE_APP_SIGN_IN };
    }
  }

  /** The address of Identity's authorize endpoint for `request`, with a fresh state and nonce, for a browser to open. */
  signInRequestUrl(request: SignInRequest): string {
    const url = new URL(AUTHORIZE_PATH, this.baseUrl);
    url.search = new URLSearchParams({
      client_id: request.clientId,
      response_type: request.responseType,
      scope: request.scope,
      redirect_uri: request.redirectUri,
      state: crypto.randomUUID(),
      nonce: crypto.randomUUID(),
      ...(request.codeChallenge === undefined ? {} : { code_challenge: request.codeChallenge, code_challenge_method: 'S256' }),
    }).toString();
    return url.toString();
  }

  /**
   * Sends `request` to Identity's authorize endpoint and follows Identity's redirects while they
   * stay on its own origin, as a browser would. A redirect off Identity (back to the app) is
   * recorded, not followed. Returns the page it ended on, whatever its status. Outside any
   * OpenAPI document (Identity publishes none), so not contract-checked.
   */
  async sendSignInRequest(request: SignInRequest): Promise<SignInAnswer> {
    const identityOrigin = new URL(this.baseUrl).origin;
    let url = this.signInRequestUrl(request);
    for (let hop = 0; hop <= MAX_SIGN_IN_HOPS; hop++) {
      const response = await this.request.get(url, { maxRedirects: 0 });
      const location = response.headers()['location'];
      if (response.status() >= 300 && response.status() < 400 && location !== undefined) {
        const next = new URL(location, response.url());
        if (next.origin !== identityOrigin) return { status: response.status(), redirectedOffIdentity: next.toString() };
        url = next.toString();
        continue;
      }
      const answer = await readPageAnswer(response);
      return { ...answer, ...readErrorPage(await response.text()) };
    }
    throw new Error(`GET ${AUTHORIZE_PATH} for ${request.clientId}: more than ${MAX_SIGN_IN_HOPS} redirects on Identity's origin`);
  }

  /**
   * Opens Identity's error page by its address, with `errorId` when given, as a user typing it
   * would. Returns its answer whatever its status. Outside any OpenAPI document (Identity publishes
   * none), so not contract-checked.
   */
  async openErrorPage(errorId?: string): Promise<ErrorPageAnswer> {
    const response = await this.request.get(`${this.baseUrl}${ERROR_PATH}`, {
      maxRedirects: 0,
      params: errorId === undefined ? {} : { errorId },
    });
    const main = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(await response.text())?.[1];
    if (main === undefined) throw new Error(`GET ${ERROR_PATH} -> ${response.status()}, expected a page with Identity's <main> content`);
    return { status: response.status(), content: textOf(main) };
  }

  /**
   * Posts `request` to Identity's token endpoint as a form, the way an app asks for a token for
   * itself. Returns Identity's answer whatever its status. Outside any OpenAPI document (Identity
   * publishes none), so not contract-checked; OAuth answers JSON, read only for its error code and
   * whether it holds an access token.
   */
  async requestToken(request: TokenRequest): Promise<TokenAnswer> {
    const response = await this.request.post(`${this.baseUrl}${TOKEN_PATH}`, {
      maxRedirects: 0,
      form: {
        grant_type: request.grantType,
        client_id: request.clientId,
        ...(request.clientSecret === undefined ? {} : { client_secret: request.clientSecret }),
      },
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`POST ${TOKEN_PATH} -> ${response.status()}, expected a JSON body, got: ${text.slice(0, 200)}`);
    }
    const fields = new Map<string, unknown>(typeof body === 'object' && body !== null ? Object.entries(body) : []);
    const error = fields.get('error');
    return {
      status: response.status(),
      ...(typeof error === 'string' ? { error } : {}),
      tokenIssued: fields.has('access_token'),
    };
  }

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
   * Posts the login form opened with `openLoginForm`, pressing Login, with 'Remember me' unticked
   * unless `fields.rememberLogin` ticks it.
   * Returns Identity's answer without following a redirect, whatever its status.
   */
  async submitLogin(form: LoginForm, fields: LoginFields): Promise<LoginOutcome> {
    const response = await this.request.post(`${this.baseUrl}${LOGIN_PATH}`, {
      maxRedirects: 0,
      form: {
        [LOGIN_FIELD.username]: fields.username,
        [LOGIN_FIELD.password]: fields.password,
        [LOGIN_FIELD.rememberLogin]: fields.rememberLogin ? 'true' : 'false',
        [LOGIN_FIELD.returnUrl]: fields.returnUrl ?? form.returnUrl,
        [LOGIN_FIELD.button]: LOGIN_BUTTON_VALUE,
        ...(fields.withoutAntiforgeryToken ? {} : { [LOGIN_FIELD.antiforgeryToken]: form.antiforgeryToken }),
      },
    });
    const { status, location, landsOn } = readRedirect(response);
    return {
      status,
      ...(location === undefined ? {} : { location }),
      ...(landsOn === undefined ? {} : { landsOn }),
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
   * When this context's sign-in to Identity expires, as Identity's sign-in cookie says: its expiry
   * for a persistent cookie, `'session'` for one that ends when the browser closes. Read from the
   * cookie the last successful login in this context set; throws when there is none.
   */
  async signInCookieExpiry(): Promise<Date | 'session'> {
    const { cookies } = await this.request.storageState();
    const cookie = cookies.find(candidate => candidate.name === IDENTITY_APPLICATION_COOKIE);
    if (cookie === undefined) throw new Error(`signInCookieExpiry: no ${IDENTITY_APPLICATION_COOKIE} cookie in this context; did a login succeed in it?`);
    return cookie.expires === -1 ? 'session' : new Date(cookie.expires * 1000);
  }

  /**
   * The address of one of Identity's pages, such as a page object's `URL_PATH`, for a browser to
   * open. Identity is on another origin than the web app, which page objects can't know.
   */
  pageUrl(path: string): string {
    return new URL(path, this.baseUrl).toString();
  }

  /**
   * Opens Identity's grants page as this context's signed-in user and reads the apps it lists.
   * Throws unless Identity serves the page (200): a context not signed in is sent to the login
   * form instead. Outside any OpenAPI document (Identity publishes none), so not contract-checked.
   */
  async openGrants(): Promise<GrantsPage> {
    const response = await this.request.get(`${this.baseUrl}${GRANTS_PATH}`, { maxRedirects: 0 });
    if (response.status() !== 200) {
      throw new Error(`GET ${GRANTS_PATH} -> ${response.status()}${response.headers()['location'] ? ` to ${response.headers()['location']}` : ''}, expected 200 with the grants page; is the context signed in to Identity?`);
    }
    const html = await response.text();
    const cards = html.split(/<div\b[^>]*class="card"[^>]*>/i).slice(1);
    const grants = cards.map(card => readGrant(card));
    const antiforgeryToken = readInputs(html).find(input => input.name === REVOKE_FIELD.antiforgeryToken)?.value;
    const noAppsMessage = /<div\b[^>]*class="[^"]*\balert-info\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(html)?.[1];
    return {
      grants,
      ...(antiforgeryToken === undefined ? {} : { antiforgeryToken }),
      ...(noAppsMessage === undefined ? {} : { noAppsMessage: textOf(noAppsMessage) }),
    };
  }

  /**
   * Asks for Identity's grants page and returns the answer without following a redirect, whatever
   * its status: for a context not signed in, where Identity sends it instead. Outside any OpenAPI
   * document (Identity publishes none), so not contract-checked.
   */
  async requestGrants(): Promise<RedirectOutcome> {
    const response = await this.request.get(`${this.baseUrl}${GRANTS_PATH}`, { maxRedirects: 0 });
    return readRedirect(response);
  }

  /**
   * Posts a grants page's 'Revoke Access' form for `clientId`, sending `antiforgeryToken` as the
   * form's token when given (from `openGrants()` or another form opened in this context). Returns
   * Identity's answer without following a redirect, whatever its status. Outside any OpenAPI
   * document (Identity publishes none), so not contract-checked.
   */
  async revokeAccess(clientId: string, antiforgeryToken?: string): Promise<RedirectOutcome> {
    const response = await this.request.post(`${this.baseUrl}${REVOKE_PATH}`, {
      maxRedirects: 0,
      form: {
        [REVOKE_FIELD.clientId]: clientId,
        ...(antiforgeryToken === undefined ? {} : { [REVOKE_FIELD.antiforgeryToken]: antiforgeryToken }),
      },
    });
    return readRedirect(response);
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

/** Reads where an answer sends the browser: its status, `Location`, the Identity page it lands on and, for the login form, the return address it carries. */
function readRedirect(response: APIResponse): RedirectOutcome {
  const location = response.headers()['location'];
  const resolved = location === undefined ? undefined : new URL(location, response.url());
  const landsOn = isRedirectTo(response, GRANTS_PATH) ? 'grants page' : isRedirectTo(response, LOGIN_PATH) ? 'login form' : undefined;
  const returnUrl = landsOn === 'login form' ? resolved?.searchParams.get(LOGIN_FIELD.returnUrl) ?? undefined : undefined;
  return {
    status: response.status(),
    ...(resolved === undefined ? {} : { location: resolved.toString() }),
    ...(landsOn === undefined ? {} : { landsOn }),
    ...(returnUrl === undefined ? {} : { returnUrl }),
  };
}

async function readPageAnswer(response: APIResponse): Promise<IdentityPageAnswer> {
  const html = await response.text();
  const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  return { status: response.status(), ...(heading === undefined ? {} : { heading: textOf(heading) }) };
}

/**
 * The error code and description Identity's error page shows inside its alert: the code as
 * `<strong><em>: code</em></strong>`, the description in the `<div>` after it
 * (`src/Identity.API/Views/Shared/Error.cshtml:19-30`). Neither is there on other pages, nor on the
 * error page with no error behind it.
 */
function readErrorPage(html: string): Pick<SignInAnswer, 'error' | 'errorDescription'> {
  const alert = /<div\b[^>]*class="[^"]*\balert-danger\b[^"]*"[^>]*>([\s\S]*?)<\/strong>\s*(?:<div\b[^>]*>([\s\S]*?)<\/div>)?/i.exec(html);
  const code = alert?.[1] === undefined ? undefined : /<em\b[^>]*>([\s\S]*?)<\/em>/i.exec(alert[1])?.[1];
  if (alert === null || code === undefined) return {};
  const description = alert[2];
  return {
    error: textOf(code).replace(/^:\s*/, ''),
    ...(description === undefined ? {} : { errorDescription: textOf(description) }),
  };
}

/**
 * One app's card on the grants page: its name in the title's `<strong>`, its client id in the
 * revoke form's hidden field, and the lists under the 'Identity Grants' and 'API Grants' labels
 * (`Views/Grants/Index.cshtml:23-84`). Throws when the card has no name or client id: the markup changed.
 */
function readGrant(card: string): ListedGrant {
  const appName = /<strong\b[^>]*>([\s\S]*?)<\/strong>/i.exec(card)?.[1];
  const clientId = readInputs(card).find(input => input.name === REVOKE_FIELD.clientId)?.value;
  if (appName === undefined || clientId === undefined) {
    throw new Error(`GET ${GRANTS_PATH}: an app's card has no name or no client id where expected (Views/Grants/Index.cshtml may have changed)`);
  }
  const listUnder = (label: string): string[] => {
    const list = new RegExp(`<label\\b[^>]*>\\s*${label}\\s*</label>\\s*<ul\\b[^>]*>([\\s\\S]*?)</ul>`, 'i').exec(card)?.[1];
    return list === undefined ? [] : [...list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(([, text = '']) => textOf(text));
  };
  return { clientId, appName: textOf(appName), identityGrants: listUnder('Identity Grants'), apiGrants: listUnder('API Grants') };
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
