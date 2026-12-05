import type { ColumnReorderHandleBreakpoint } from "./types"

const HANDLE_VISIBILITY: Record<ColumnReorderHandleBreakpoint, string> = {
  always: "inline-flex",
  sm: "hidden sm:inline-flex",
  md: "hidden md:inline-flex",
  lg: "hidden lg:inline-flex",
  xl: "hidden xl:inline-flex",
  never: "hidden",
}

/** Map a handle breakpoint to its responsive visibility classes. */
export function getColumnReorderHandleClass(
  breakpoint: ColumnReorderHandleBreakpoint = "sm"
): string {
  return HANDLE_VISIBILITY[breakpoint]
}
