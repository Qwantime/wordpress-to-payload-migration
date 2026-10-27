import { assertNoBaseRouteCollision, detailRoutePath } from "#generate/steps/scaffold/detail-route.ts";

describe("detailRoutePath for WordPress collection patterns", () => {
  it("keeps a literal shared date prefix as static route segments", () => {
    expect(detailRoutePath("/2026/02/06/:slug")).toBe("src/app/(frontend)/2026/02/06/[slug]/page.tsx");
  });

  it("keeps a plain custom-post-type pattern", () => {
    expect(detailRoutePath("/gutenverse-form/:slug")).toBe("src/app/(frontend)/gutenverse-form/[slug]/page.tsx");
  });

  it("does not report a base-route collision for a date-prefixed pattern", () => {
    expect(() => assertNoBaseRouteCollision("/2026/02/06/:slug")).not.toThrow();
  });
});
