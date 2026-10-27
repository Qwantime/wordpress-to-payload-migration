import type { InventoryCrawler } from "#adapters/shared/inventory.ts";
import { collectionsWithoutSharedPrefix } from "#adapters/shared/pages.ts";
import { crawlWordPress } from "#adapters/wordpress/crawl.ts";
import { assertPrettyPermalinks, assertSiteRoot } from "#adapters/wordpress/scope.ts";
import { basePathOf } from "#lib/url.ts";

export const wordpressInventoryCrawler: InventoryCrawler = async (context) => {
  assertPrettyPermalinks(context.sourceUrl, context.platformHints.wordpressPlainPermalinks);
  assertSiteRoot(context.sourceUrl, context.platformHints.wordpressBasePath);

  const { pages, warnings } = await crawlWordPress({
    origin: context.origin,
    basePath: basePathOf(context.sourceUrl),
    sourceUrl: context.sourceUrl,
    sitemapUrls: context.sitemapUrls,
    store: context.store,
    maxPages: context.maxPages,
    logger: context.logger,
  });

  const demotionWarnings = collectionsWithoutSharedPrefix(pages).map(
    (key) => `collection ${key} has no shared URL prefix; its pages are kept as static pages`,
  );
  for (const message of demotionWarnings) {
    context.logger.warn(message);
  }

  return { pages, warnings: [...warnings, ...demotionWarnings] };
};
