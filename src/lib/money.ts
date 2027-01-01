// COP currency formatting for evDogs. Exposed to Muten via `use cop from "~/lib/money.ts"`.
import { local } from "./t.js";

const fmt = new Intl.NumberFormat(local, {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function cop(n: number): string {
  return fmt.format(n || 0);
}
