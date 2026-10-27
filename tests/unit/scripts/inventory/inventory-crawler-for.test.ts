import { describe, expect, it } from "vitest";

import { wordpressInventoryCrawler } from "#adapters/wordpress/inventory.ts";
import { inventoryCrawlerFor } from "#inventory/inventory-crawler-for.ts";

describe("inventoryCrawlerFor", () => {
  it("returns the wordpress crawler, the only crawler this tool has", () => {
    expect(inventoryCrawlerFor()).toBe(wordpressInventoryCrawler);
  });
});
