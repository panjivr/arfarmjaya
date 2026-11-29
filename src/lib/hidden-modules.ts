/** Halaman yang dinonaktifkan sementara. Data dan implementasi tetap disimpan. */
export const TEMPORARILY_HIDDEN_PATHS = [
  "/dashboard", "/gudang", "/reporting", "/inventory", "/transactions", "/purchase",
  "/receiving", "/distribution", "/requests", "/stock-opname", "/categories",
  "/suppliers", "/warehouses", "/racks",
] as const;

export function isTemporarilyHidden(pathname: string): boolean {
  return TEMPORARILY_HIDDEN_PATHS.some((path) => pathname === path || pathname.startsWith(path + "/"));
}
