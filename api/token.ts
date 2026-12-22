/** Returns the access token an API service sends, fetching it on first use. */
export type TokenProvider = () => Promise<string>;
