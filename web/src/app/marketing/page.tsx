"use client";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Bars } from "@/components/charts";
import { useStore } from "@/components/store";
import { Card, Empty, Tag, Title } from "@/components/ui";
import { api, type Link } from "@/lib/api";
import { addDays, color, num, PRODUCTS, rupees, shortDay, weekday } from "@/lib/format";

const CHANNELS = [["youtube", "YouTube"], ["instagram", "Instagram"], ["whatsapp", "WhatsApp"], ["telegram", "Telegram"], ["website", "Website"], ["other", "Other"]];

export default function Marketing() {
  const { report: r, days } = useStore();
  if (!r) return null;
  const by = Object.entries(r.videos.reduce<Record<string, { n: number; v: number }>>((a, v) => { const b = (a[v.product] ??= { n: 0, v: 0 }); b.n++; b.v += v.views; return a; }, {}))
    .map(([p, b]) => ({ p, ...b })).sort((a, b) => b.v - a.v);
  const ads = r.ads.spend_paise > 0;
  return (
    <>
      <Title sub="What you published, what it brought, and which links people install from.">Marketing</Title>
      <Plan videos={r.videos} today={r.to} />
      <Card className="mt-3" title="Videos" note={`“This period” is views gained in the last ${days} days.`}>
        {r.videos.length === 0 ? <Empty title="No videos yet">Videos appear after the first sync.</Empty> : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Videos table">
            <table className="data min-w-[640px]">
              <thead><tr><th>Video</th><th>Published</th><th className="num">Views</th><th className="num">This period</th><th className="num">Likes</th><th className="num">Likes per 100 views</th></tr></thead>
              <tbody>{r.videos.map((v) => (
                <tr key={v.id}>
                  <td className="w-1/2"><a href={`https://www.youtube.com/shorts/${v.id}`} target="_blank" rel="noreferrer" className="line-clamp-2 font-medium underline-offset-4 hover:underline">{v.title}</a><Tag product={v.product} /></td>
                  <td className="whitespace-nowrap">{shortDay(v.published)}</td><td className="num font-semibold">{num(v.views)}</td><td className="num">{num(v.gained)}</td>
                  <td className="num">{num(v.likes)}</td><td className="num">{v.views ? ((v.likes / v.views) * 100).toFixed(1) : "–"}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="Views by product" note="All time.">
          {by.length ? <Bars rows={by.map((b) => ({ id: b.p, name: `${PRODUCTS[b.p]} (${b.n} video${b.n === 1 ? "" : "s"})`, value: b.v, hue: color(b.p) }))} /> : <Empty title="No videos yet" />}
        </Card>
        <Card title="Where installs come from" note={`The last ${days} days.`}>
          {r.channels.length ? <Bars rows={r.channels.map((c) => ({ id: c.label, name: c.label, value: c.value, hue: "#e11d48" }))} />
            : <Empty title="No installs tracked yet">Share a tracked link from below. Installs show here once the apps report to this server.</Empty>}
        </Card>
      </div>
      <Links />
      <Card className="mt-3" title="Paid ads" note="All campaigns, all time.">
        {ads ? (
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {[["Spent", rupees(r.ads.spend_paise)], ["Earned", rupees(r.ads.revenue_paise)], ["Profit", rupees(r.ads.profit_paise)], ["Installs", num(r.ads.installs)], ["Cost per install", r.ads.installs ? rupees(r.ads.cpi_paise) : "–"]].map(([k, v]) => (
              <div key={k}><dt className="text-sm text-ink-muted">{k}</dt><dd className="font-display text-2xl font-bold tabular-nums">{v}</dd></div>))}
          </dl>
        ) : <Empty title="No paid ads running">Campaigns you start in the Ampli Owner app show up here with their cost and earnings.</Empty>}
      </Card>
    </>
  );
}

/** Four weeks of the Tuesday, Thursday, Saturday upload plan. */
function Plan({ videos, today }: { videos: { published: string }[]; today: string }) {
  const start = addDays(today, -21 - ((weekday(today) + 6) % 7));
  const first = videos.reduce((a, v) => (v.published < a ? v.published : a), "9999");
  const count = (d: string) => videos.filter((v) => v.published === d).length;
  const cells = Array.from({ length: 28 }, (_, i) => addDays(start, i));
  const planned = cells.filter((d) => [2, 4, 6].includes(weekday(d)) && d >= first && d < today);
  const kept = planned.filter((d) => count(d) > 0).length;
  return (
    <Card title="Upload plan" note={planned.length ? `A Short every Tuesday, Thursday and Saturday. ${kept} of ${planned.length} planned days done since your first video.` : "A Short every Tuesday, Thursday and Saturday."}>
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="pb-1 text-xs text-ink-muted">{d}</span>)}
        {cells.map((d) => {
          const n = count(d), plan = [2, 4, 6].includes(weekday(d)) && d >= first;
          const state = n ? `${n} video${n === 1 ? "" : "s"}` : plan ? (d < today ? "Missed" : d === today ? "Due today" : "Planned") : "";
          return (
            <div key={d} aria-label={`${shortDay(d)}${state ? `: ${state}` : ""}`} className={`flex h-14 flex-col items-center justify-center rounded-lg text-xs ${n ? "bg-brand text-white" : plan ? "border border-line" : "text-ink-faint"} ${d === today ? "outline outline-2 outline-offset-1 outline-ink" : ""}`}>
              <span className="tabular-nums">{shortDay(d)}</span>
              {state && <span className={`hidden text-[11px] sm:block ${n ? "" : "text-ink-muted"}`}>{state}</span>}
              {state && <span aria-hidden className="sm:hidden">{n || (d < today ? "✕" : "○")}</span>}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Links() {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [error, setError] = useState("");
  const [product, setProduct] = useState("mp3");
  const [channel, setChannel] = useState("youtube");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(0);
  const load = () => api<Link[]>("/v1/links").then(setLinks).catch((e) => setError(e.message));
  useEffect(() => { void load(); }, []);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await api("/v1/links", "POST", { product, channel, label }); setLabel(""); await load(); }
    catch (err) { setError((err as Error).message); }
    setBusy(false);
  };
  const copy = async (l: Link) => {
    try { await navigator.clipboard.writeText(l.url); setCopied(l.id); setTimeout(() => setCopied(0), 1500); }
    catch { setError("Your browser blocked copying. Open the link and copy it from the address bar."); }
  };
  return (
    <Card className="mt-3" title="Tracked links" note="Use a different link in each place, and you see which one brings installs and Pro purchases.">
      <form onSubmit={create} className="grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end">
        <label className="text-sm font-medium">App<select className="field mt-1.5" value={product} onChange={(e) => setProduct(e.target.value)}>{["mp3", "carhub", "naukri"].map((p) => <option key={p} value={p}>{PRODUCTS[p]}</option>)}</select></label>
        <label className="text-sm font-medium">Where you will share it<select className="field mt-1.5" value={channel} onChange={(e) => setChannel(e.target.value)}>{CHANNELS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="text-sm font-medium">Note (optional)<input className="field mt-1.5" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <button className="btn btn-solid" disabled={busy}>{busy ? "Creating…" : "Create link"}</button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
      {links && links.length > 0 && (
        <div className="table-wrap mt-5"><table className="data min-w-[520px]"><thead><tr><th>Link</th><th>App</th><th className="num">Installs</th><th className="num">Pro</th><th><span className="sr-only">Copy</span></th></tr></thead>
          <tbody>{links.map((l) => (
            <tr key={l.id}><td><span className="font-medium">{l.channel_name}</span>{l.label && <span className="block text-xs text-ink-muted">{l.label}</span>}</td><td><Tag product={l.product} /></td>
              <td className="num">{num(l.installs)}</td><td className="num">{num(l.pro_sales)}</td>
              <td className="text-right"><button className="btn btn-line" onClick={() => copy(l)}>{copied === l.id ? <><Check size={15} />Copied</> : <><Copy size={15} />Copy</>}</button></td></tr>))}</tbody></table></div>
      )}
      {links?.length === 0 && <p className="mt-5 text-sm text-ink-muted">No links yet. Create the first one for your next video&apos;s description.</p>}
    </Card>
  );
}
