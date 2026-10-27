import { wordpressInventoryCrawler } from "#adapters/wordpress/inventory.ts";

import type { InventoryCrawler } from "#adapters/shared/inventory.ts";

export function inventoryCrawlerFor(): InventoryCrawler {
  return wordpressInventoryCrawler;
}
