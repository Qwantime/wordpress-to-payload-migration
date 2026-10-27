import { loadHtml } from "#lib/html.ts";

export interface WordPressPageClass {
  isWordPress: boolean;
  kind: "static" | "item" | "excluded";
  typeMarker: boolean;
  postType?: string;
  objectId?: string;
  localeId?: string;
}

const WP_MARKER_RE =
  /^(?:wp-embed-responsive|wp-singular|wp-theme-[a-z0-9_-]+|postid-\d+|page-id-\d+|home|blog|archive|search|error404)$/;
const EXCLUDED_CLASSES = new Set(["paged", "search", "error404", "attachment"]);
const SINGLE_TYPE_RE = /^single-(?!format-|paged-)([a-z0-9_-]+)$/;
const OBJECT_ID_RE = /^(?:postid|page-id)-(\d+)$/;
const TYPE_MARKERS = new Set(["single", "page", "home", "blog", "post-type-archive"]);

export function classifyWordPressPage(html: string): WordPressPageClass {
  const $ = loadHtml(html);
  const classes = ($("body").attr("class") ?? "").split(/\s+/).filter((token) => token !== "");
  const localeId = $("html").attr("lang");
  const objectId = classes.map((token) => OBJECT_ID_RE.exec(token)?.[1]).find((id) => id !== undefined);
  const base = {
    isWordPress: classes.some((token) => WP_MARKER_RE.test(token)),
    typeMarker: classes.some((token) => TYPE_MARKERS.has(token) || OBJECT_ID_RE.test(token)),
    ...(objectId !== undefined && { objectId }),
    ...(localeId !== undefined && { localeId }),
  };

  const isArchive = classes.includes("archive") && !classes.includes("post-type-archive");
  if (isArchive || classes.some((token) => EXCLUDED_CLASSES.has(token))) return { ...base, kind: "excluded" };

  const postType =
    classes.includes("single") ?
      classes.map((token) => SINGLE_TYPE_RE.exec(token)?.[1]).find((type) => type !== undefined)
    : undefined;
  if (postType !== undefined) return { ...base, kind: "item", postType };

  return { ...base, kind: "static" };
}
