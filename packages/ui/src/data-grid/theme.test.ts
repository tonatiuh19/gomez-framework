import { describe, expect, it } from "vitest";
import {
  createDataGridTheme,
  defaultDataGridThemeTokens,
} from "./theme";

describe("createDataGridTheme", () => {
  it("builds a theme with default tokens", () => {
    const theme = createDataGridTheme();
    expect(theme).toBeTruthy();
    expect(defaultDataGridThemeTokens.accentColor).toBe("#C9A24B");
  });

  it("allows brand overrides", () => {
    const theme = createDataGridTheme({ accentColor: "#112233" });
    expect(theme).toBeTruthy();
  });
});
