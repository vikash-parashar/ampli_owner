"use client";
import { useState } from "react";
import { Bars } from "@/components/charts";
import { useStore } from "@/components/store";
import { Card, Delta, Empty, Pick, Title } from "@/components/ui";
import type { Metric } from "@/lib/api";
import { change, color, METRICS, num, PRODUCTS, shortDay, show } from "@/lib/format";

type VideoSort = "views" | "gained" | "likes" | "perDay";

export default function Compare() {
  const { report: r, days } = useStore();
  const [app, setApp] = useState<Metric>("downloads");
  const [sort, setSort] = useState<VideoSort>("views");
  if (!r) return null;
  const age = (day: string) => Math.max(1, Math.round((Date.parse(r.to) - Date.parse(day)) / 864e5) + 1);
  const videos = r.videos.map((v) => ({ v, n: sort === "perDay" ? Math.round(v.views / age(v.published)) : v[sort] })).sort((a, b) => b.n - a.n);
  const apps = r.products.map((p) => ({ p, v: p.current[app] }));
  return (
    <>
      <Title sub="This period against the last one, app against app, video against video.">Compare</Title>
      <Card title={`Last ${days} days against the ${days} before`} note={`${shortDay(r.from)} to ${shortDay(r.to)}, and ${shortDay(r.prev_from)} to ${shortDay(r.prev_to)}`}>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Period comparison">
          <table className="data min-w-[440px]">
            <thead><tr><th>Number</th><th className="num">Before</th><th className="num">Now</th><th className="num">Change</th></tr></thead>
            <tbody>{METRICS.map(({ id, name }) => (
              <tr key={id}><td>{name}</td><td className="num text-ink-muted">{show(id, r.previous[id])}</td><td className="num text-base font-semibold">{show(id, r.current[id])}</td>
                <td className="num"><Delta change={change(id, r.current[id], r.previous[id])} none={r.current[id] === null ? "No data yet" : "No earlier data"} /></td></tr>
            ))}</tbody>
          </table>
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="Videos" note="Views per day evens out old and new videos.">
          <Pick label="Compare videos by" value={sort} onChange={setSort} options={[{ id: "views", name: "Total views" }, { id: "gained", name: "This period" }, { id: "perDay", name: "Views per day" }, { id: "likes", name: "Likes" }]} />
          <div className="mt-5">{videos.length ? <Bars rows={videos.slice(0, 10).map(({ v, n }) => ({ id: v.id, name: v.title, value: n, hue: color(v.product), href: `https://www.youtube.com/shorts/${v.id}` }))} format={num} />
            : <Empty title="No videos yet" />}</div>
          <Legend ids={[...new Set(r.videos.map((v) => v.product))]} />
        </Card>
        <Card title="Apps" note={`The last ${days} days.`}>
          <Pick label="Compare apps by" value={app} onChange={setApp} options={METRICS.filter((m) => ["downloads", "pro_sales", "revenue_paise"].includes(m.id)).map((m) => ({ id: m.id, name: m.short }))} />
          <div className="mt-5">{apps.some((a) => a.v !== null) ? <Bars rows={apps.map(({ p, v }) => ({ id: p.id, name: p.name, value: v ?? 0, hue: color(p.id) }))} format={(n) => show(app, n)} />
            : <Empty title="No app numbers yet">Connect Google Play, or add a day by hand in Settings.</Empty>}</div>
          <div className="table-wrap mt-6">
            <table className="data"><thead><tr><th>App, all time</th><th className="num">Downloads</th><th className="num">Pro</th><th className="num">Revenue</th><th className="num">Rating</th></tr></thead>
              <tbody>{r.products.map((p) => (
                <tr key={p.id}><td>{p.name}</td><td className="num">{show("downloads", p.all_time.downloads)}</td><td className="num">{show("pro_sales", p.all_time.pro_sales)}</td>
                  <td className="num">{show("revenue_paise", p.all_time.revenue_paise)}</td><td className="num">{p.rating?.toFixed(1) ?? "–"}</td></tr>))}</tbody></table>
          </div>
        </Card>
      </div>
    </>
  );
}

function Legend({ ids }: { ids: string[] }) {
  if (ids.length < 2) return null;
  return <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">{ids.map((id) => <li key={id} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: color(id) }} />{PRODUCTS[id]}</li>)}</ul>;
}
