import { describe, expect, it } from "vitest";
import { landingPageHtml } from "../src/landing-page";
import { handleAppRequest } from "../src/app-handler";

describe("Phase 4 landing page", () => {
  const html = landingPageHtml();

  it("renders the public landing page sections and CTAs", () => {
    expect(html).toContain("Stockroom Inventory");
    expect(html).toContain("Know what's in stock. Know what to order next.");
    expect(html).toContain("Get started");
    expect(html).toContain("Explore features");
    expect(html).toContain("Problem &amp; solution");
    expect(html).toContain("The essentials for inventory and purchasing.");
    expect(html).toContain("A simple workflow from stock to reorder.");
    expect(html).toContain("A workspace designed for clarity.");
    expect(html).toContain("Start free, upgrade when you grow");
    expect(html).toContain("Starter");
    expect(html).toContain("$19/month");
    expect(html).toContain("Questions, answered plainly.");
    expect(html).toContain("Bring clarity to your inventory operations.");
  });

  it("uses real supported sign-in routes for CTAs", () => {
    expect(html).toContain('href="/sign-in?next=%2Fapp%2Fdashboard"');
    expect(html).not.toContain("stripe");
    expect(html).not.toContain("/checkout");
    expect(html).not.toContain("Create fake");
  });

  it("does not include fake testimonials, stats, or invented contact/legal links", () => {
    expect(html).not.toContain("testimonial");
    expect(html).not.toContain("Trusted by");
    expect(html).not.toContain("Fortune");
    expect(html).not.toContain("10,000");
    expect(html).not.toContain("Privacy Policy");
    expect(html).not.toContain("Terms of Service");
    expect(html).not.toContain("mailto:");
  });

  it("marks preview data as illustrative only", () => {
    expect(html).toContain("Illustrative dashboard preview");
    expect(html).toContain("Illustrative preview only. Sample data is shown for demonstration and does not represent real customer data.");
  });

  it("includes mobile navigation and section anchors", () => {
    expect(html).toContain('id="mobileNavToggle"');
    expect(html).toContain('id="mobileMenu"');
    expect(html).toContain('href="#features"');
    expect(html).toContain('href="#how-it-works"');
    expect(html).toContain('href="#pricing"');
  });

  it("keeps protected app routes protected (unauthenticated redirect)", async () => {
    const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } } as any;
    const auth = { api: { getSession: async () => null } } as any;
    const res = await handleAppRequest(new Request("https://example.com/app/dashboard"), env, auth);
    expect(res?.status).toBe(302);
    expect(res?.headers.get("location")).toContain("/sign-in?next=");
  });
});
