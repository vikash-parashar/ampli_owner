export type Num = number | null;
export type Totals = { revenue_paise: Num; downloads: Num; pro_sales: Num; views: Num; subscribers: Num };
export type Metric = keyof Totals;
export type Day = Totals & { day: string; subscribers_total: Num; views_total: Num };
export type Product = { id: string; name: string; current: Totals; previous: Totals; all_time: Totals; rating: Num; days: Day[] };
export type Video = {
  id: string; title: string; product: string; published: string; views: number; likes: number; gained: number;
  history: { day: string; views: number }[];
};
export type Source = { connected: boolean; last_sync_at: string | null; last_error: string };
export type Report = {
  days: number; from: string; to: string; prev_from: string; prev_to: string;
  current: Totals; previous: Totals; all_time: Totals; series: Day[]; products: Product[]; videos: Video[];
  channels: { label: string; value: number; pct: number }[];
  ads: { spend_paise: number; revenue_paise: number; installs: number; roas: number; cpi_paise: number; profit_paise: number };
  sources: Record<"youtube" | "play" | "admob" | "ads", Source>;
};
export type Link = { id: number; product: string; channel: string; channel_name: string; label: string; url: string; installs: number; pro_sales: number };
export type Stat = Record<string, number | string | null> & { product: string; day: string };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { "X-Ampli-Web": "1", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your internet and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error || `The server answered ${res.status}. Try again in a minute.`);
  return data as T;
}
