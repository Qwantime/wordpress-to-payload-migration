import type { MediaNormalizer } from "#assets/types.ts";
import { sanitizeFileName } from "#lib/fs.ts";
import { basePathOf } from "#lib/url.ts";

import type { CanonicalAsset } from "#adapters/shared/canonical-asset.ts";

const UPLOADS_SEGMENT = "/wp-content/uploads/";
const MULTISITE_UPLOADS_RE = /^\/wp-content\/uploads\/sites\/\d+\//;
const SIZE_SUFFIX_RE = /-\d+x\d+(?=\.[a-z0-9]+$)/i;
const SCALED_SUFFIX_RE = /-scaled(?=\.[a-z0-9]+$)/i;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function originalSegment(segment: string): string {
  return segment.replace(SIZE_SUFFIX_RE, "").replace(SCALED_SUFFIX_RE, "");
}

function prefixSiteBasePath(url: URL, siteUrl: string): void {
  if (url.origin !== new URL(siteUrl).origin || !MULTISITE_UPLOADS_RE.test(url.pathname)) return;
  url.pathname = `${basePathOf(siteUrl).replace(/\/$/, "")}${url.pathname}`;
}

export function canonicalizeWordPressUploadUrl(rawUrl: string, siteUrl?: string): string {
  const url = new URL(rawUrl);
  if (!url.pathname.includes(UPLOADS_SEGMENT)) return rawUrl;
  const segments = url.pathname.split("/");
  segments[segments.length - 1] = originalSegment(segments.at(-1) ?? "");
  url.pathname = segments.join("/");
  if (siteUrl !== undefined) prefixSiteBasePath(url, siteUrl);
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function uploadPath(canonicalUrl: string): string | undefined {
  const { pathname } = new URL(canonicalUrl);
  const index = pathname.indexOf(UPLOADS_SEGMENT);
  return index < 0 ? undefined : safeDecode(pathname.slice(index + UPLOADS_SEGMENT.length));
}

function lastSegment(url: string): string {
  return safeDecode(new URL(url).pathname.split("/").pop() ?? "");
}

function createNormalizer(siteUrl?: string): MediaNormalizer {
  return {
    canonicalize(rawUrl: string): CanonicalAsset {
      const canonicalUrl = canonicalizeWordPressUploadUrl(rawUrl, siteUrl);
      const platformId = uploadPath(canonicalUrl);
      if (platformId === undefined) return { canonicalUrl };
      const name = lastSegment(canonicalUrl);
      return { canonicalUrl, platformId, ...(name !== "" && { originalName: name }) };
    },
    isVariant(): boolean {
      return false;
    },
    fileName(canonicalUrl: string): string {
      return sanitizeFileName(lastSegment(canonicalUrl));
    },
  };
}

export const wordpressMediaNormalizer = createNormalizer();

export function wordpressMediaNormalizerFor(siteUrl: string): MediaNormalizer {
  return createNormalizer(siteUrl);
}
