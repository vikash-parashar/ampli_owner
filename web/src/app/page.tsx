"use client";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DayChart } from "@/components/charts";
import { useStore } from "@/components/store";
import { Card, Delta, Empty, Pick, Tag, Title } from "@/components/ui";
import type { Metric, Report } from "@/lib/api";
import { change, longDay, METRICS, nextGoal, num, PRODUCTS, rupees, show, weekday } from "@/lib/format";

/** Which source fills a number, so an empty tile can say what to connect. */
const NEEDS: Record<Metric, string> = {
  views: "Waiting for the first sync", subscribers: "Waiting for two days of data",
  downloads: "Needs Google Play", pro_sales: "Needs Google Play", revenue_paise: "Needs Google Play or AdMob",
};

function headline(r: Report): string {
  const today = r.series[r.series.length - 1];
  if (today.views === null) return "Today's numbers aren't in yet";
  const parts = [`${num(today.views)} new view${today.views === 1 ? "" : "s"}`];
  if (today.downloads !== null) parts.push(`${num(today.downloads)} download${today.downloads === 1 ? "" : "s"}`);
  return `${parts.join(" and ")} today`;
}

function insights(r: Report): string[] {
  const out: string[] = [];
  const best = [...r.videos].sort((a, b) => b.gained - a.gained)[0];
  const gained = r.videos.reduce((n, v) => n + v.gained, 0);
  if (best && best.gained > 0) out.push(`“${best.title}” brought ${num(best.gained)} of the ${num(gained)} views your videos gained in this period.`);
  const views = r.all_time.views, subs = r.all_time.subscribers;
  if (views !== null && subs !== null && views >= 100) out.push(`${num(views)} views have led to ${num(subs)} subscriber${subs === 1 ? "" : "s"}. ${subs / views < 0.002 ? "Ask viewers to subscribe in the last two seconds of each Short." : ""}`.trim());
  const by: Record<string, { n: number; v: number }> = {};
  for (const v of r.videos) { const b = (by[v.product] ??= { n: 0, v: 0 }); b.n++; b.v += v.views; }
  const avg = Object.entries(by).map(([p, b]) => ({ p, a: Math.round(b.v / b.n) })).sort((a, b) => b.a - a.a);
  if (avg.length > 1) {
    const top = avg[0], low = avg[avg.length - 1];
    out.push(`${PRODUCTS[top.p]} videos average ${num(top.a)} views. ${PRODUCTS[low.p]} videos average ${num(low.a)}.`);
  }
  if ([2, 4, 6].includes(weekday(r.to)) && !r.videos.some((v) => v.published === r.to)) out.push("Today is an upload day (Tue, Thu, Sat) and no video is out yet.");
  if (subs !== null) out.push(`Next subscriber goal: ${num(nextGoal(subs))}.`);
  return out;
}

export default function Home() {
  const { report: r, days } = useStore();
  const [metric, setMetric] = useState<Metric>("views");
  if (!r) return null;
  const m = METRICS.find((x) => x.id === metric)!;
  const flow: { id: Metric; name: string }[] = [
    { id: "views", name: "Views" }, { id: "downloads", name: "Downloads" }, { id: "pro_sales", name: "Pro purchases" }, { id: "revenue_paise", name: "Net revenue" }];
  return (
    <>
      <Title sub={`${longDay(r.to)}. Changes compare the last ${days} days with the ${days} before.`}>{headline(r)}</Title>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {METRICS.map(({ id, name }, i) => {
          const v = r.current[id];
          return (
            <Card key={id} className={i === 0 ? "col-span-2 lg:col-span-1" : ""}>
              <h2 className="font-sans text-sm text-ink-muted">{name}</h2>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums tracking-tight">{show(id, v)}</p>
              <div className="mt-2">{v === null ? <span className="text-xs text-ink-faint">{NEEDS[id]}</span> : <Delta change={change(id, v, r.previous[id])} />}</div>
            </Card>
          );
        })}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={`${m.name} per day`}>
          <Pick label="Number to show" value={metric} onChange={setMetric} options={METRICS.map((x) => ({ id: x.id, name: x.short }))} />
          <div className="mt-4">
            {r.current[metric] === null ? <Empty title="No numbers yet">{NEEDS[metric]}. <Link className="underline underline-offset-4" href="/settings/">Open Settings</Link></Empty>
              : <DayChart label={`${m.name} per day`} points={r.series.map((d) => ({ day: d.day, value: d[metric] }))} format={(n) => show(metric, n)}
                  axisFormat={metric === "revenue_paise" ? rupees : undefined} />}
          </div>
        </Card>
        <Card title="What stands out">
          <ul className="space-y-3 text-sm leading-relaxed">
            {insights(r).map((t) => <li key={t} className="border-b border-line pb-3 last:border-0 last:pb-0">{t}</li>)}
            {r.videos.length === 0 && <li className="text-ink-muted">Insights appear after the first sync.</li>}
          </ul>
        </Card>
      </div>

      <Card className="mt-3" title="From view to money" note={`The last ${days} days, step by step.`}>
        <ol className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] sm:items-center">
          {flow.map((f, i) => {
            const v = r.current[f.id], before = i > 0 ? r.current[flow[i - 1].id] : null;
            const rate = f.id !== "revenue_paise" && v !== null && before ? `${((v / before) * 100).toFixed(1)}% of ${flow[i - 1].name.toLowerCase()}` : null;
            return [
              i > 0 && <li key={`${f.id}-arrow`} aria-hidden className="grid place-items-center text-ink-faint"><ChevronRight size={18} className="rotate-90 sm:rotate-0" /></li>,
              <li key={f.id} className="rounded-xl bg-sunk px-4 py-3">
                <p className="text-sm text-ink-muted">{f.name}</p>
                <p className="font-display text-2xl font-bold tabular-nums">{show(f.id, v)}</p>
                <p className="text-xs text-ink-muted">{v === null ? NEEDS[f.id] : rate ?? "\u00a0"}</p>
              </li>,
            ];
          })}
        </ol>
      </Card>

      <Card className="mt-3" title="Latest videos" action={<Link href="/marketing/" className="text-sm font-medium underline-offset-4 hover:underline">All marketing</Link>}>
        {r.videos.length === 0 ? <Empty title="No videos yet">Videos appear after the first sync.</Empty> : (
          <ul className="divide-y divide-line">
            {r.videos.slice(0, 4).map((v) => (
              <li key={v.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" width={96} height={54} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="h-[54px] w-24 shrink-0 rounded-lg bg-sunk object-cover" />
                <div className="min-w-0 flex-1">
                  <a href={`https://www.youtube.com/shorts/${v.id}`} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm font-medium underline-offset-4 hover:underline">{v.title}</a>
                  <Tag product={v.product} />
                </div>
                <div className="text-right"><p className="font-semibold tabular-nums">{num(v.views)}</p><p className="text-xs text-ink-muted">views</p></div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
