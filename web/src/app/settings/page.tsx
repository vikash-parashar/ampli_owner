"use client";
import { CircleCheck, CircleDashed, LogOut, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useStore } from "@/components/store";
import { Card, Title } from "@/components/ui";
import { api, type Stat } from "@/lib/api";
import { PRODUCTS, when } from "@/lib/format";

const SOURCES = [
  { id: "youtube", name: "YouTube", gives: "Views, likes and subscribers", how: "Set YOUTUBE_CHANNEL_ID on the server." },
  { id: "play", name: "Google Play", gives: "Downloads, Pro purchases, revenue and ratings", how: "Create a service account, invite it in Play Console, then set PLAY_SERVICE_ACCOUNT_JSON and PLAY_GCS_BUCKET." },
  { id: "admob", name: "AdMob", gives: "Ad earnings", how: "Connect it from the Ampli Owner app, under Settings." },
  { id: "ads", name: "Ad accounts", gives: "Ad spend, clicks and installs", how: "Connect Meta, TikTok or Google Ads from the Ampli Owner app." },
] as const;

export default function SettingsPage() {
  const { report: r, reload, signOut } = useStore();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (!r) return null;
  const sync = async () => {
    setBusy(true); setNote(null);
    try {
      const res = await api<{ errors: string[] }>("/v1/integrations/sync", "POST");
      setNote(res.errors.length ? { ok: false, text: res.errors.join(". ") } : { ok: true, text: "Everything is up to date." });
      await reload();
    } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  return (
    <>
      <Title action={<button className="btn btn-line" onClick={() => signOut().catch((e) => setNote({ ok: false, text: e.message }))}><LogOut size={16} />Sign out</button>}>Settings</Title>
      <Card title="Where the numbers come from" note="Everything updates by itself twice a day."
        action={<button className="btn btn-solid shrink-0" onClick={sync} disabled={busy}><RefreshCw size={16} className={busy ? "animate-spin" : ""} />{busy ? "Updating…" : "Update now"}</button>}>
        {note && <p role="status" className={`mb-4 rounded-xl bg-sunk px-4 py-3 text-sm ${note.ok ? "text-good" : "text-bad"}`}>{note.text}</p>}
        <ul className="divide-y divide-line">
          {SOURCES.map((s) => {
            const st = r.sources[s.id], bad = st.connected && st.last_error;
            const Icon = !st.connected ? CircleDashed : bad ? TriangleAlert : CircleCheck;
            return (
              <li key={s.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                <Icon size={20} className={`mt-0.5 shrink-0 ${!st.connected ? "text-ink-faint" : bad ? "text-bad" : "text-good"}`} aria-hidden />
                <div className="min-w-0">
                  <p className="font-semibold">{s.name} <span className="font-normal text-ink-muted">{!st.connected ? "not connected" : bad ? "has a problem" : "connected"}</span></p>
                  <p className="text-sm text-ink-muted">{s.gives}{st.last_sync_at ? `. Last updated ${when(st.last_sync_at)}` : ""}</p>
                  {!st.connected && <p className="mt-1 text-sm">{s.how}</p>}
                  {bad && <p className="mt-1 break-words text-sm text-bad">{st.last_error}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <AddDay today={r.to} done={reload} />
    </>
  );
}

/** Numbers typed by hand until Google Play is connected. Saving replaces the three numbers for that app and day only. */
function AddDay({ today, done }: { today: string; done: () => Promise<void> }) {
  const [product, setProduct] = useState("mp3");
  const [day, setDay] = useState(today);
  const [v, setV] = useState({ installs: "", pro_sales: "", rupees: "" });
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setNote(null);
    const bad = Object.values(v).some((x) => x !== "" && !(Number(x) >= 0)) || [v.installs, v.pro_sales].some((x) => x !== "" && !Number.isInteger(Number(x)));
    if (bad) return setNote({ ok: false, text: "Use plain numbers, like 12." });
    if (Object.values(v).every((x) => x === "")) return setNote({ ok: false, text: "Fill in at least one number." });
    if (!day || day > today) return setNote({ ok: false, text: "Pick today or an earlier day." });
    setBusy(true);
    try {
      const old = (await api<Stat[]>(`/v1/stats?product=${product}&from=${day}&to=${day}`))[0] ?? { product, day };
      await api("/v1/stats", "PUT", [{ ...old, ...(v.installs !== "" && { installs: Number(v.installs) }), ...(v.pro_sales !== "" && { pro_sales: Number(v.pro_sales) }),
        ...(v.rupees !== "" && { pro_revenue_paise: Math.round(Number(v.rupees) * 100) }) }]);
      setV({ installs: "", pro_sales: "", rupees: "" });
      setNote({ ok: true, text: "Saved." });
      await done();
    } catch (err) { setNote({ ok: false, text: (err as Error).message }); }
    setBusy(false);
  };
  const box = (k: keyof typeof v, name: string, hint?: string) => (
    <label className="text-sm font-medium">{name}{hint && <span className="font-normal text-ink-muted"> {hint}</span>}
      <input className="field mt-1.5 tabular-nums" inputMode="decimal" value={v[k]} onChange={(e) => { setV({ ...v, [k]: e.target.value }); setNote(null); }} /></label>);
  return (
    <Card className="mt-3" title="Add a day by hand" note="For app numbers until Google Play is connected. Empty boxes stay as they are.">
      <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">App<select className="field mt-1.5" value={product} onChange={(e) => setProduct(e.target.value)}>{["mp3", "carhub", "naukri"].map((p) => <option key={p} value={p}>{PRODUCTS[p]}</option>)}</select></label>
        <label className="text-sm font-medium">Day<input type="date" className="field mt-1.5" max={today} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        {box("installs", "Downloads that day")}{box("pro_sales", "Pro purchases that day")}{box("rupees", "Money received", "in ₹, after fees")}
        <div className="flex items-end"><button className="btn btn-solid w-full" disabled={busy}>{busy ? "Saving…" : "Save day"}</button></div>
      </form>
      {note && <p role="status" className={`mt-3 text-sm ${note.ok ? "text-good" : "text-bad"}`}>{note.text}</p>}
    </Card>
  );
}
