import { themeQuartz, type Theme } from "ag-grid-community";

export type DataGridThemeTokens = {
  accentColor?: string;
  backgroundColor?: string;
  borderColor?: string;
  headerBackgroundColor?: string;
  headerTextColor?: string;
  foregroundColor?: string;
  rowHoverColor?: string;
  fontFamily?: string;
  fontSize?: number;
  headerFontSize?: number;
  headerFontWeight?: number;
};

/** Default Gomez admin grid look (navy / gold). Override per product brand. */
export const defaultDataGridThemeTokens: Required<DataGridThemeTokens> = {
  accentColor: "#C9A24B",
  backgroundColor: "#ffffff",
  borderColor: "rgba(11, 31, 58, 0.12)",
  headerBackgroundColor: "#0b1f3a",
  headerTextColor: "#F5F5F5",
  foregroundColor: "#0b1f3a",
  rowHoverColor: "rgba(201, 162, 75, 0.08)",
  fontFamily: "Inter, sans-serif",
  fontSize: 13,
  headerFontSize: 11,
  headerFontWeight: 700,
};

export function createDataGridTheme(
  tokens: DataGridThemeTokens = {},
): Theme {
  return themeQuartz.withParams({
    ...defaultDataGridThemeTokens,
    ...tokens,
  });
}
