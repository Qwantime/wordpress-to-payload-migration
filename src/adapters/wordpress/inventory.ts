import type { InventoryCrawler } from "#adapters/shared/inventory.ts";
import { crawlWordPress } from "#adapters/wordpress/crawl.ts";
import { assertSiteRoot } from "#adapters/wordpress/scope.ts";
import { basePathOf } from "#lib/url.ts";

export const wordpressInventoryCrawler: InventoryCrawler = async (context) => {
  assertSiteRoot(context.sourceUrl, context.platformHints.wordpressBasePath);

  return crawlWordPress({
    origin: context.origin,
    basePath: basePathOf(context.sourceUrl),
    sourceUrl: context.sourceUrl,
    sitemapUrls: context.sitemapUrls,
    store: context.store,
    maxPages: context.maxPages,
    logger: context.logger,
  });
};
