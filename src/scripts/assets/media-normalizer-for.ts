import { wordpressMediaNormalizerFor } from "#adapters/wordpress/media-normalize.ts";

import type { MediaNormalizer } from "./types.ts";

export function mediaNormalizerFor(siteUrl: string): MediaNormalizer {
  return wordpressMediaNormalizerFor(siteUrl);
}
