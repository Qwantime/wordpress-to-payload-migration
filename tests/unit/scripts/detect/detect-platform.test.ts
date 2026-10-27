import { DETECT_STEP_ID } from "#detect/constants/ids.ts";
import { detectPlatform } from "#detect/detect-platform.ts";
import { CONFIDENCE_THRESHOLD } from "#detect/scoring.ts";
import { detectDataSchema } from "#ir/detect.ts";
import type { ProbeData } from "#probe/read-probe-data.ts";

function probeData(overrides: Partial<ProbeData> = {}): ProbeData {
  return {
    sourceUrl: "https://example.com/",
    homeHtml: "<html><head></head><body></body></html>",
    homeHttp: { status: 200, finalUrl: "https://example.com/", redirectChain: [], headers: {} },
    ...overrides,
  };
}

const uploads = Array.from(
  { length: 5 },
  (_, i) => `<img src="/savara-lite/wp-content/uploads/sites/173/2026/03/a${i}.webp">`,
).join("");

const WORDPRESS_HTML = `<html lang="en-US"><head>
<meta name="generator" content="WordPress 7.1" />
<link rel="https://api.w.org/" href="https://example.com/savara-lite/wp-json/" />
</head><body class="home blog wp-embed-responsive wp-theme-savara-lite">${uploads}</body></html>`;

const PLAIN_HTML = "<html><head></head><body><p>Hello world</p></body></html>";

describe("detectPlatform", () => {
  it("exposes the detect step id", () => {
    expect(DETECT_STEP_ID).toBe("detect");
  });

  it("detects a WordPress page: verdict wordpress, base path hint populated", () => {
    const result = detectPlatform(probeData({ homeHtml: WORDPRESS_HTML }));

    expect(result.verdict).toBe("wordpress");
    expect(result.scores.wordpress.hasTier1Strong).toBe(true);
    expect(result.platformHints.wordpressBasePath).toBe("/savara-lite/");
    expect(() => detectDataSchema.parse(result)).not.toThrow();
  });

  it("reports unknown with a zero score for plain HTML with no platform signals", () => {
    const result = detectPlatform(probeData({ homeHtml: PLAIN_HTML }));

    expect(result.verdict).toBe("unknown");
    expect(result.scores.wordpress.score).toBe(0);
    expect(() => detectDataSchema.parse(result)).not.toThrow();
  });

  it("stays unknown when only a block class and the wp-admin robots rule are present", () => {
    const result = detectPlatform(
      probeData({
        homeHtml: '<html><head></head><body><p class="wp-block-paragraph"></p></body></html>',
        robotsTxt: "User-agent: *\nDisallow: /wp-admin/\n",
      }),
    );

    expect(result.verdict).toBe("unknown");
    expect(result.scores.wordpress.hasTier1Strong).toBe(false);
  });

  it("wires thresholds from the scoring module constants", () => {
    const result = detectPlatform(probeData());

    expect(result.thresholds).toEqual({ confidence: CONFIDENCE_THRESHOLD });
  });

  it("is pure: its only input is ProbeData", () => {
    const a = detectPlatform(probeData({ homeHtml: WORDPRESS_HTML }));
    const b = detectPlatform(probeData({ homeHtml: WORDPRESS_HTML }));
    expect(a).toEqual(b);
  });
});
