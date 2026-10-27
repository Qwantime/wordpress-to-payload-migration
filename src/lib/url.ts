export function normalizeUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  url.hash = "";

  if (url.pathname !== "/") {
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  }

  return url.toString();
}

export function routeFromUrl(url: string, basePath = "/"): string {
  const pathname = new URL(normalizeUrl(url)).pathname;
  const base = basePath.replace(/\/+$/, "");
  if (base === "") return pathname;
  if (pathname === base) return "/";
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
}

export function basePathOf(siteUrl: string): string {
  const { pathname } = new URL(siteUrl);
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

export function siteRootOf(siteUrl: string): string {
  return `${new URL(siteUrl).origin}${basePathOf(siteUrl).replace(/\/$/, "")}`;
}
