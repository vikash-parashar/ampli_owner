"use client";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { DayChart } from "@/components/charts";
import { useStore } from "@/components/store";
import { Card, Empty, Title } from "@/components/ui";
import { api, type Num, type Report } from "@/lib/api";
import { addDays, nextGoal, num, rupees, shortDay } from "@/lib/format";

/** Average per day over the last week that has data; needs three days before it says anything. */
function pace(r: Report, m: "views" | "subscribers" | "downloads" | "pro_sales"): number | null {
  const known = r.series.slice(-7).map((d) => d[m]).filter((v): v is number => v !== null);
  return known.length >= 3 ? known.reduce((a, b) => a + b, 0) / known.length : null;
}

function Goal({ name, value, perDay, today }: { name: string; value: Num; perDay: number | null; today: string }) {
  if (value === null) return null;
  const goal = nextGoal(value), left = goal - value;
  const days = perDay && perDay > 0 ? Math.ceil(left / perDay) : null;
  return (
    <li>
      <div className="flex items-baseline justify-between gap-4"><span className="font-medium">{name}</span>
        <span className="tabular-nums text-ink-muted"><b className="text-ink">{num(value)}</b> of {num(goal)}</span></div>
      <div role="progressbar" aria-label={`${name} goal`} aria-valuenow={value} aria-valuemin={0} aria-valuemax={goal} className="mt-2 h-3 overflow-hidden rounded-full bg-sunk">
        <motion.div className="h-full rounded-full bg-brand" style={{ width: `${(value / goal) * 100}%`, originX: 0 }} initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.6 }} />
      </div>
      <p className="mt-1.5 text-sm text-ink-muted">
        {perDay === null ? "The pace shows after three days of data." : days === null ? "Not growing in the last week." : days > 365 ? `At ${perDay.toFixed(1)} a day, this is more than a year away.`
          : `At ${perDay < 10 ? perDay.toFixed(1) : num(Math.round(perDay))} a day, around ${shortDay(addDays(today, days))}.`}
      </p>
    </li>
  );
}

export default function Growth() {
  const { report } = useStore();
  const [year, setYear] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const load = () => { setError(""); api<Report>("/v1/report?days=365").then(setYear).catch((e) => setError(e.message)); };
  useEffect(load, []);
  if (error) return <Empty title={error}><button className="btn btn-line mt-3" onClick={load}>Try again</button></Empty>;
  if (!report || !year) return <div className="h-72 animate-pulse rounded-2xl bg-sunk" aria-label="Loading growth" />;

  const first = year.series.findIndex((d) => d.views_total !== null || d.downloads !== null || d.revenue_paise !== null);
  const span = first < 0 ? [] : year.series.slice(first);
  const running = (m: "downloads" | "revenue_paise") => { let t: Num = null; return span.map((d) => { if (d[m] !== null) t = (t ?? 0) + d[m]!; return { day: d.day, value: t }; }); };
  const charts = [
    { name: "Total YouTube views", points: span.map((d) => ({ day: d.day, value: d.views_total })), format: num },
    { name: "Subscribers", points: span.map((d) => ({ day: d.day, value: d.subscribers_total })), format: num },
    { name: "Total downloads", points: running("downloads"), format: num },
    { name: "Total net revenue", points: running("revenue_paise"), format: rupees, axis: rupees },
  ];
  const at = year.all_time;
  return (
    <>
      <Title sub={span.length ? `Running totals since tracking began on ${shortDay(span[0].day)}.` : "Running totals start with the first sync."}>Growth</Title>
      <Card title="Next goals" note="The date is a guess from your average over the last 7 days. One viral video changes it.">
        {at.views === null && at.downloads === null ? <Empty title="Goals appear after the first sync" /> : (
          <ul className="grid gap-6 sm:grid-cols-2">
            <Goal name="YouTube views" value={at.views} perDay={pace(year, "views")} today={year.to} />
            <Goal name="Subscribers" value={at.subscribers} perDay={pace(year, "subscribers")} today={year.to} />
            <Goal name="App downloads" value={at.downloads} perDay={pace(year, "downloads")} today={year.to} />
            <Goal name="Pro purchases" value={at.pro_sales} perDay={pace(year, "pro_sales")} today={year.to} />
          </ul>
        )}
      </Card>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {charts.map((c) => (
          <Card key={c.name} title={c.name}>
            {c.points.some((p) => p.value !== null) ? <DayChart kind="line" label={c.name} points={c.points} format={c.format} axisFormat={c.axis} />
              : <Empty title="No numbers yet">Connect Google Play, or add a day by hand in Settings.</Empty>}
          </Card>
        ))}
      </div>
    </>
  );
}
