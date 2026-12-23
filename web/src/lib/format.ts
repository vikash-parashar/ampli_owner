import type { Metric, Num } from "./api";

const int = new Intl.NumberFormat("en-IN");
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export const METRICS: { id: Metric; name: string; short: string }[] = [
  { id: "views", name: "YouTube views", short: "Views" },
  { id: "subscribers", name: "New subscribers", short: "Subscribers" },
  { id: "downloads", name: "App downloads", short: "Downloads" },
  { id: "pro_sales", name: "Pro purchases", short: "Pro" },
  { id: "revenue_paise", name: "Net revenue", short: "Revenue" },
];

export const PRODUCTS: Record<string, string> = {
  mp3: "Ampli MP3 Player", carhub: "Ampli Car Hub", naukri: "Ampli Naukri", dnd: "Do Not Die", other: "Other",
};
export const color = (product: string) => `var(--p-${product in PRODUCTS ? product : "other"})`;

export const num = (n: number) => int.format(n);
export const rupees = (paise: number) => money.format(paise / 100);
/** A missing number is shown as a dash: no source has reported it, which is not zero. */
export const show = (m: Metric, v: Num) => (v === null ? "–" : m === "revenue_paise" ? rupees(v) : num(v));

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
export const shortDay = (day: string) => utc(day).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDay = (day: string) => utc(day).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const addDays = (day: string, n: number) => new Date(utc(day).getTime() + n * 864e5).toISOString().slice(0, 10);
export const weekday = (day: string) => utc(day).getUTCDay();
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export type Change = { text: string; dir: -1 | 0 | 1 };
export function change(m: Metric, cur: Num, prev: Num): Change | null {
  if (cur === null || prev === null) return null;
  const d = cur - prev;
  if (d === 0) return { text: "No change", dir: 0 };
  const sign = d > 0 ? "+" : "−";
  const by = prev > 0 ? `${num(Math.round((Math.abs(d) / prev) * 100))}%` : show(m, Math.abs(d));
  return { text: sign + by, dir: d > 0 ? 1 : -1 };
}

/** The next round target: 10, 25, 50, 100, 250, 500, 1000... */
export function nextGoal(n: number): number {
  for (let p = 10; ; p *= 10) for (const k of [1, 2.5, 5]) if (p * k > n) return p * k;
}
