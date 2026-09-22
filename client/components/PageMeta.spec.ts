import { describe, expect, it } from "vitest";
import {
  absoluteUrl,
  getSiteOrigin,
  organizationSchema,
  websiteSchema,
} from "./PageMeta";

describe("PageMeta helpers", () => {
  it("absoluteUrl joins relative paths to origin", () => {
    expect(absoluteUrl("/logo.png", "https://example.com")).toBe(
      "https://example.com/logo.png",
    );
    expect(absoluteUrl("https://cdn.example.com/a.png", "https://example.com")).toBe(
      "https://cdn.example.com/a.png",
    );
  });

  it("getSiteOrigin returns a non-empty origin string", () => {
    expect(getSiteOrigin().length).toBeGreaterThan(0);
  });

  it("organizationSchema includes required Organization fields", () => {
    const schema = organizationSchema();
    expect(schema["@type"]).toBe("Organization");
    expect(schema.name).toBe("Gomez Framework");
    expect(schema.url).toBeTruthy();
    expect(schema.logo).toContain("/logo.png");
  });

  it("websiteSchema includes WebSite type", () => {
    const schema = websiteSchema();
    expect(schema["@type"]).toBe("WebSite");
    expect(schema.name).toBe("Gomez Framework");
  });
});
