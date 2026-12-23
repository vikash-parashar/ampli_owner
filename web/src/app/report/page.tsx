"use client";
import { Download, Printer } from "lucide-react";
import { useState } from "react";
import { useStore } from "@/components/store";
import { Card, Pick, Title } from "@/components/ui";
import type { Day, Metric, Num } from "@/lib/api";
import { longDay, METRICS, num, shortDay, show, weekday } from "@/lib/format";

type Row = Day & { name: string };

/** Adds days into Monday-to-Sunday weeks; running totals keep the week's last known value. */
function weekly(days: Day[]): Row[] {
  const out: Day[][] = [];
  for (const d of days) { if (!out.length || weekday(d.day) === 1) out.push([]); out[out.length - 1].push(d); }
  return out.map((w) => {
    const sum = (m: Metric) => w.reduce<Num>((a, d) => (d[m] === null ? a : (a ?? 0) + d[m]!), null);
    const last = (k: "views_total" | "subscribers_total") => w.reduce<Num>((a, d) => d[k] ?? a, null);
    const one = w.length === 1;
    return {
      ...w[0], name: one ? shortDay(w[0].day) : `${shortDay(w[0].day)} – ${shortDay(w[w.length - 1].day)}`,
      views: sum("views"), subscribers: sum("subscribers"), downloads: sum("downloads"), pro_sales: sum("pro_sales"), revenue_paise: sum("revenue_paise"),
      views_total: last("views_total"), subscribers_total: last("subscribers_total"),
    };
  });
}

function download(rows: Row[], from: string, to: string) {
  const head = ["Period", "New views", "Total views", "New subscribers", "Total subscribers", "Downloads", "Pro purchases", "Net revenue (INR)"];
  const cell = (n: Num) => (n === null ? "" : String(n));
  const body = rows.map((r) => [`"${r.name}"`, cell(r.views), cell(r.views_total), cell(r.subscribers), cell(r.subscribers_total), cell(r.downloads), cell(r.pro_sales),
    r.revenue_paise === null ? "" : (r.revenue_paise / 100).toFixed(2)].join(","));
  const url = URL.createObjectURL(new Blob(["\ufeff" + [head.join(","), ...body].join("\r\n")], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: `ampli-report-${from}-to-${to}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ReportPage() {
  const { report: r, days } = useStore();
  const [by, setBy] = useState<"day" | "week">("day");
  if (!r) return null;
  const rows: Row[] = (by === "day" ? r.series.map((d) => ({ ...d, name: longDay(d.day) })) : weekly(r.series)).reverse();
  const total = (n: Num) => (n === null ? "–" : num(n));
  return (
    <>
      <Title sub={`${shortDay(r.from)} to ${shortDay(r.to)}. A dash means no source reported that number.`} action={
        <div className="no-print flex gap-2">
          <button className="btn btn-line" onClick={() => window.print()}><Printer size={16} />Print</button>
          <button className="btn btn-solid" onClick={() => download(rows, r.from, r.to)}><Download size={16} />Download CSV</button>
        </div>}>Report</Title>
      <Card title={by === "day" ? "Day by day" : "Week by week"} action={<Pick label="Group by" value={by} onChange={setBy} options={[{ id: "day", name: "Days" }, { id: "week", name: "Weeks" }]} />}>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Report table">
          <table className="data min-w-[720px]">
            <thead><tr><th>{by === "day" ? "Day" : "Week"}</th><th className="num">New views</th><th className="num">Total views</th><th className="num">New subscribers</th>
              <th className="num">Total subscribers</th><th className="num">Downloads</th><th className="num">Pro</th><th className="num">Net revenue</th></tr></thead>
            <tbody>
              <tr className="font-semibold"><td>All {days} days</td><td className="num">{show("views", r.current.views)}</td><td className="num">{total(r.all_time.views)}</td>
                <td className="num">{show("subscribers", r.current.subscribers)}</td><td className="num">{total(r.all_time.subscribers)}</td>
                <td className="num">{show("downloads", r.current.downloads)}</td><td className="num">{show("pro_sales", r.current.pro_sales)}</td><td className="num">{show("revenue_paise", r.current.revenue_paise)}</td></tr>
              {rows.map((d) => (
                <tr key={d.day}><td className="whitespace-nowrap">{d.name}</td><td className="num">{show("views", d.views)}</td><td className="num text-ink-muted">{total(d.views_total)}</td>
                  <td className="num">{show("subscribers", d.subscribers)}</td><td className="num text-ink-muted">{total(d.subscribers_total)}</td>
                  <td className="num">{show("downloads", d.downloads)}</td><td className="num">{show("pro_sales", d.pro_sales)}</td><td className="num">{show("revenue_paise", d.revenue_paise)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="mt-4 text-sm text-ink-muted">{METRICS[4].name} is what is left after GST and Google&apos;s fee.</p>
    </>
  );
}
