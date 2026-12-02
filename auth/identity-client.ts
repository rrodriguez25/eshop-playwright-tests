import { randomUUID } from 'node:crypto';
import { test, type APIRequest, type APIRequestContext, type APIResponse } from '@playwright/test';

export type Credentials = { username: string; password: string };

/** Cookies and origins of a logged-in session, as `storageState` takes them. */
export type SessionState = Awaited<ReturnType<APIRequestContext['storageState']>>;

/**
 * A client registered in Identity that receives access tokens straight in its redirect (the
 * implicit flow, no client secret), such as the Swagger UI client of one of eShop's APIs.
 */
export type TokenClient = {
  /** Identity's base URL. */
  authority: string;
  clientId: string;
  /** Space-separated scopes, such as `orders`. */
  scope: string;
  /** Must equal one of the client's registered redirect URIs exactly. */
  redirectUri: string;
};

export type LoginStep = 'open login form' | 'submit credentials' | 'complete sign-in' | 'issue token';

export class LoginError extends Error {
  constructor(
    readonly username: string,
    readonly step: LoginStep,
    detail: string,
  ) {
    super(`Login as ${username} failed at ${step}: ${detail}`);
    this.name = 'LoginError';
  }
}

/** The web app page that starts the login. eShop: `src/WebApp/Components/Pages/User/LogIn.razor`. */
const WEB_LOGIN_PATH = '/user/login';

/** Identity's OAuth authorize endpoint (Duende IdentityServer's default path). */
const AUTHORIZE_PATH = '/connect/authorize';

/**
 * Identity's login form. eShop: `src/Identity.API/Views/Account/Login.cshtml` and
 * `src/Identity.API/Quickstart/Account/LoginInputModel.cs`.
 */
const LOGIN_FORM = {
  username: 'Username',
  password: 'Password',
  rememberLogin: 'RememberLogin',
  returnUrl: 'ReturnUrl',
  antiforgeryToken: '__RequestVerificationToken',
  button: 'button',
  loginButtonValue: 'login',
} as const;

/** A field of the form Identity returns after a successful login, posted on to the web app. */
const AUTHORIZATION_CODE_FIELD = 'code';

/**
 * What Identity's login form shows for a wrong username or password, and also for a locked
 * account. eShop: `src/Identity.API/Quickstart/Account/AccountOptions.cs`.
 */
const INVALID_CREDENTIALS_MESSAGE = 'Invalid username or password';

/**
 * Options for each login's request context. The storage is set empty on purpose: a context made
 * inside a test otherwise starts from the test's `storageState`, which for a static user holds
 * their Identity cookie, and Identity then skips the login form.
 */
const FRESH_CONTEXT = { ignoreHTTPSErrors: true, storageState: { cookies: [], origins: [] } };

type LoginForm = { url: string; returnUrl: string; antiforgeryToken: string };
type SignInForm = { action: string; fields: Record<string, string> };

/**
 * Logs users in to eShop's web app over HTTP, without a browser, by running Identity's
 * authorization-code flow the way a browser would. Each login uses its own request context, so
 * one user's Identity cookie never logs in the next user.
 */
export class IdentityClient {
  constructor(
    private readonly request: APIRequest,
    private readonly webBaseUrl: string,
  ) {}

  /** Logs the user in and returns the session, ready to pass to a browser as `storageState`. */
  async logIn(credentials: Credentials): Promise<SessionState> {
    const { username } = credentials;
    return test.step(`Log in as ${username} over HTTP`, async () => {
      const context = await this.request.newContext(FRESH_CONTEXT);
      try {
        const loginForm = await this.openLoginForm(context, username, new URL(WEB_LOGIN_PATH, this.webBaseUrl).toString());
        const signInForm = await this.submitCredentials(context, loginForm, credentials);
        await this.completeSignIn(context, signInForm, username);
        return await context.storageState();
      } finally {
        await context.dispose();
      }
    });
  }

  /**
   * Logs the user in to Identity for `client` and returns the access token Identity issues to it
   * for that user. Each call logs in again in its own request context; nothing is kept.
   */
  async requestAccessToken(credentials: Credentials, client: TokenClient): Promise<string> {
    const { username } = credentials;
    return test.step(`Get a '${client.scope}' access token for ${username}`, async () => {
      const context = await this.request.newContext(FRESH_CONTEXT);
      try {
        const state = randomUUID();
        const authorizeUrl = new URL(AUTHORIZE_PATH, client.authority);
        authorizeUrl.search = new URLSearchParams({
          client_id: client.clientId,
          response_type: 'token',
          scope: client.scope,
          redirect_uri: client.redirectUri,
          state,
          nonce: randomUUID(),
        }).toString();
        const loginForm = await this.openLoginForm(context, username, authorizeUrl.toString());
        const callbackUrl = await this.submitCredentialsForRedirect(context, loginForm, credentials);
        return await this.readAccessToken(context, callbackUrl, client, state, username);
      } finally {
        await context.dispose();
      }
    });
  }

  /**
   * Opens a URL that redirects to Identity's login form: the web app's login page, or Identity's
   * authorize endpoint for another client.
   */
  private async openLoginForm(context: APIRequestContext, username: string, url: string): Promise<LoginForm> {
    const response = await context.get(url);
    const fields = readInputs(await response.text());
    const returnUrl = fields[LOGIN_FORM.returnUrl];
    const antiforgeryToken = fields[LOGIN_FORM.antiforgeryToken];
    const required = [LOGIN_FORM.username, LOGIN_FORM.password, LOGIN_FORM.returnUrl, LOGIN_FORM.antiforgeryToken];
    const missing = required.filter(field => !(field in fields));
    if (!response.ok() || returnUrl === undefined || antiforgeryToken === undefined || missing.length > 0) {
      throw new LoginError(username, 'open login form',
        `${describe('GET', url, response)} did not show Identity's login form` +
        (missing.length > 0 ? `; missing fields: ${missing.join(', ')}` : ''));
    }
    return { url: withoutQuery(response.url()), returnUrl, antiforgeryToken };
  }

  /** Posts the credentials. On success Identity answers with a form that carries the code onward. */
  private async submitCredentials(
    context: APIRequestContext,
    loginForm: LoginForm,
    { username, password }: Credentials,
  ): Promise<SignInForm> {
    const response = await this.postCredentials(context, loginForm, { username, password });
    const html = await response.text();
    const action = readFormAction(html);
    const fields = readInputs(html);
    if (!response.ok() || action === undefined || fields[AUTHORIZATION_CODE_FIELD] === undefined) {
      throw credentialsError(username, loginForm, response, html, 'the sign-in form');
    }
    return { action, fields };
  }

  /**
   * Posts the credentials for a client other than the web app. Identity answers with a redirect
   * back to its authorize endpoint, returned here unfollowed.
   * eShop: `src/Identity.API/Quickstart/Account/AccountController.cs`, `Login`.
   */
  private async submitCredentialsForRedirect(
    context: APIRequestContext,
    loginForm: LoginForm,
    credentials: Credentials,
  ): Promise<string> {
    const response = await this.postCredentials(context, loginForm, credentials, { maxRedirects: 0 });
    const location = response.headers()['location'];
    if (!isRedirect(response) || location === undefined) {
      throw credentialsError(credentials.username, loginForm, response, await response.text(), 'a redirect to the client');
    }
    return new URL(location, loginForm.url).toString();
  }

  /**
   * Opens Identity's authorize callback, which redirects to the client's redirect URI with the
   * token in the URL fragment (`#access_token=…&state=…`), and reads it without following.
   */
  private async readAccessToken(
    context: APIRequestContext,
    callbackUrl: string,
    client: TokenClient,
    state: string,
    username: string,
  ): Promise<string> {
    const response = await context.get(callbackUrl, { maxRedirects: 0 });
    const location = response.headers()['location'] ?? '';
    const fragment = new URLSearchParams(location.split('#')[1] ?? '');
    const token = fragment.get('access_token');
    if (!isRedirect(response) || !location.startsWith(`${client.redirectUri}#`) || !token || fragment.get('state') !== state) {
      const error = fragment.get('error');
      throw new LoginError(username, 'issue token',
        `${describe('GET', callbackUrl, response)} did not redirect to ${client.redirectUri} with an access token ` +
        `for client ${client.clientId}` + (error ? `; Identity answered ${error}` : ''));
    }
    return token;
  }

  private postCredentials(
    context: APIRequestContext,
    loginForm: LoginForm,
    { username, password }: Credentials,
    options: { maxRedirects?: number } = {},
  ): Promise<APIResponse> {
    return context.post(loginForm.url, {
      ...options,
      form: {
        [LOGIN_FORM.username]: username,
        [LOGIN_FORM.password]: password,
        [LOGIN_FORM.rememberLogin]: 'false',
        [LOGIN_FORM.returnUrl]: loginForm.returnUrl,
        [LOGIN_FORM.antiforgeryToken]: loginForm.antiforgeryToken,
        [LOGIN_FORM.button]: LOGIN_FORM.loginButtonValue,
      },
    });
  }

  /** Posts Identity's sign-in form to the web app, which sets its login cookie and redirects. */
  private async completeSignIn(context: APIRequestContext, signInForm: SignInForm, username: string): Promise<void> {
    const response = await context.post(signInForm.action, { form: signInForm.fields, maxRedirects: 0 });
    if (response.status() !== 302) {
      throw new LoginError(username, 'complete sign-in',
        `${describe('POST', signInForm.action, response)}, expected 302`);
    }
  }
}

/** Why posting the credentials didn't give what the flow expected: wrong credentials, or a changed form. */
function credentialsError(username: string, loginForm: LoginForm, response: APIResponse, html: string, expected: string): LoginError {
  const request = describe('POST', loginForm.url, response);
  return new LoginError(username, 'submit credentials', html.includes(INVALID_CREDENTIALS_MESSAGE)
    ? `Identity rejected the username or password (${request}). A locked account shows the same ` +
      'message: Identity locks an account for 5 minutes after 5 wrong passwords'
    : `${request} did not return ${expected} and showed no credentials error; ` +
      "Identity's login form may have changed");
}

/** Identity answers 302 or 303 depending on the step. */
function isRedirect(response: APIResponse): boolean {
  return response.status() >= 300 && response.status() < 400;
}

function describe(method: string, url: string, response: APIResponse): string {
  return `${method} ${withoutQuery(url)} -> ${response.status()}`;
}

function withoutQuery(url: string): string {
  const parsed = new URL(url);
  return `${parsed.origin}${parsed.pathname}`;
}

/** Name and value of every `<input>` in the page. Identity quotes attributes with " or '. */
function readInputs(html: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [, attributes = ''] of html.matchAll(/<input\b([^>]*)>/gi)) {
    const name = readAttribute(attributes, 'name');
    const value = readAttribute(attributes, 'value');
    if (name !== undefined) {
      fields[name] = value ?? '';
    }
  }
  return fields;
}

function readFormAction(html: string): string | undefined {
  for (const [, attributes = ''] of html.matchAll(/<form\b([^>]*)>/gi)) {
    const action = readAttribute(attributes, 'action');
    if (action !== undefined && /^https?:\/\//i.test(action)) {
      return action;
    }
  }
  return undefined;
}

function readAttribute(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attributes);
  const raw = match?.[1] ?? match?.[2];
  return raw === undefined ? undefined : decodeEntities(raw);
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));
    return named[code.toLowerCase()] ?? entity;
  });
}
