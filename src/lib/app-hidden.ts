import hidden from "./app-hidden-ids.json";

/**
 * Products the AFFHAN app leaves out and the website keeps (the owner, 2027-01-02: "the app hides the smoking and
 * weapons ids, and the website still shows them"). Google Play's content rating asks about tobacco and weapons; the
 * website has no such question, so nothing changes there.
 *
 * The app says it is the app with `client=app` in the address of every call (AFFHAN-FLUTTER lib/core/api.dart), never
 * a header: these answers are cached at the edge by address, so a header would let the app's shorter list be served to
 * the website or the website's full one to the app. A website visitor who types `client=app` only sees fewer products.
 *
 * Ids only, no name rule: every id's picture was seen (app-hidden-ids.json names the lists). A product added later is
 * not caught until its id is added here.
 */
export const APP_HIDDEN_IDS: ReadonlySet<number> = new Set<number>([...hidden.smoking, ...hidden.weapons]);

/** The ids as a list for `p."id" NOT IN (...)`. */
export function appHiddenIdList(): number[] {
  return [...APP_HIDDEN_IDS];
}

/** Whether this call came from the app: `client=app` in its address. */
export function isAppClient(from: URLSearchParams | URL | Request | string): boolean {
  const params =
    from instanceof URLSearchParams ? from
    : from instanceof URL ? from.searchParams
    : new URL(typeof from === "string" ? from : from.url, "http://x").searchParams;
  return params.get("client") === "app";
}

export function isAppHidden(id: number | null | undefined): boolean {
  return id != null && APP_HIDDEN_IDS.has(id);
}

/** The rows the app may show: all of them for the website. */
export function forClient<T extends { id: number }>(rows: T[], app: boolean): T[] {
  return app ? rows.filter((r) => !APP_HIDDEN_IDS.has(r.id)) : rows;
}
