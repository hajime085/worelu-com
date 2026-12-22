// Shared, deliberately scoped presentation layer for Pages' generated HTML.
// Static assets, /api/coupons, share redirect pages and other responses remain untouched.
export async function onRequest(context) {
  const response = await context.next();
  const path = new URL(context.request.url).pathname;
  // The home page loads the assets directly. Prevent duplicate execution.
  const page = /^\/(?:onsen|feature)\/[^/]+\/(?:index\.html)?$/.test(path);
  if (!page || context.request.method !== "GET" || !response.ok ||
      !response.headers.get("content-type")?.includes("text/html")) return response;
  return new HTMLRewriter().on("head", {
    element(head) {
      head.append('<link rel="stylesheet" href="/assets/worelu-design/editorial.css?v=2">' +
        '<script defer src="/assets/worelu-design/geography.js?v=1"></script>' +
        '<script defer src="/assets/worelu-design/editorial.js?v=2"></script>', { html: true });
    }
  }).transform(response);
}
