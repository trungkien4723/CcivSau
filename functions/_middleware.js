// Redirect the default pages.dev host to the canonical custom domain.
const PROD_HOST = "civsau.pages.dev";
const CANONICAL_ORIGIN = "https://civsau.ntrungkien4723.dpdns.org";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === PROD_HOST) {
    const status =
      context.request.method === "GET" || context.request.method === "HEAD" ? 301 : 308;
    return Response.redirect(CANONICAL_ORIGIN + url.pathname + url.search, status);
  }
  return context.next();
}
