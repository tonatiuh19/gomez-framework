import {
  forwardRef,
  useMemo,
  type CSSProperties,
  type ReactElement,
} from "react";
import { AgGridReact, type AgGridReactProps } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  type ColDef,
  type GridApi,
  type GridReadyEvent,
} from "ag-grid-community";
import {
  createDataGridTheme,
  type DataGridThemeTokens,
} from "./theme";

let modulesRegistered = false;

function ensureGridModules() {
  if (modulesRegistered) return;
  ModuleRegistry.registerModules([AllCommunityModule]);
  modulesRegistered = true;
}

export type DataGridProps<TData> = Omit<
  AgGridReactProps<TData>,
  "theme"
> & {
  /** Brand tokens merged onto the shared Quartz theme. */
  themeTokens?: DataGridThemeTokens;
  /** Optional wrapper class (border/radius live here so screens stay consistent). */
  className?: string;
  style?: CSSProperties;
  /** Sensible Gomez defaults; override with columnDefs as usual. */
  columnDefs?: ColDef<TData>[];
};

export type DataGridRef<TData = unknown> = AgGridReact<TData>;

/**
 * Shared AG Grid wrapper used across Gomez product apps.
 * Registers community modules once, applies brandable theme, and keeps
 * mobile-safe defaults (autoHeight + no cell focus).
 */
function DataGridInner<TData>(
  {
    themeTokens,
    className,
    style,
    domLayout = "autoHeight",
    suppressCellFocus = true,
    animateRows = true,
    onGridReady,
    ...rest
  }: DataGridProps<TData>,
  ref: React.ForwardedRef<AgGridReact<TData>>,
) {
  ensureGridModules();

  const theme = useMemo(
    () => createDataGridTheme(themeTokens),
    [themeTokens],
  );

  const handleReady = (event: GridReadyEvent<TData>) => {
    onGridReady?.(event);
  };

  return (
    <div
      className={className ?? "gomez-data-grid overflow-hidden rounded-xl border bg-white shadow-sm"}
      style={{ borderColor: "rgba(11, 31, 58, 0.12)", ...style }}
    >
      <AgGridReact<TData>
        ref={ref}
        theme={theme}
        domLayout={domLayout}
        suppressCellFocus={suppressCellFocus}
        animateRows={animateRows}
        onGridReady={handleReady}
        {...rest}
      />
    </div>
  );
}

export const DataGrid = forwardRef(DataGridInner) as <TData>(
  props: DataGridProps<TData> & {
    ref?: React.ForwardedRef<AgGridReact<TData>>;
  },
) => ReactElement | null;

export type { GridApi, ColDef };
