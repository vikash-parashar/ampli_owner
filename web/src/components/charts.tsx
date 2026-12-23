"use client";
import { motion } from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import type { Num } from "@/lib/api";
import { longDay, num, shortDay } from "@/lib/format";

export type Point = { day: string; value: Num };
const H = 240, TOP = 22, BOTTOM = 26, LEFT = 48;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Three or four round ticks from zero. Counts never get fractional ticks. */
function ticks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw && Number.isInteger(s)) ?? Math.ceil(raw));
  const out = [0];
  while (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}
const axis = (n: number) => (n >= 10000 ? Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n) : num(n));

/** One series over days, as columns (what happened each day) or a line (a running total). Days without data stay empty. */
export function DayChart({ points, kind = "bar", hue = "#e11d48", label, format = num, axisFormat = axis }: {
  points: Point[]; kind?: "bar" | "line"; hue?: string; label: string; format?: (n: number) => string; axisFormat?: (n: number) => string;
}) {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const known = points.map((p, i) => ({ i, v: p.value })).filter((p): p is { i: number; v: number } => p.v !== null);
  const ys = ticks(Math.max(0, ...known.map((p) => p.v)));
  const top = ys[ys.length - 1], floor = H - BOTTOM;
  const slot = (w - LEFT) / points.length;
  const x = (i: number) => LEFT + slot * (i + 0.5);
  const y = (v: number) => floor - (Math.max(v, 0) / top) * (floor - TOP);
  const bar = Math.min(24, Math.max(2, slot - 2));
  const peak = known.reduce<{ i: number; v: number } | null>((a, b) => (!a || b.v >= a.v ? b : a), null);
  const mark = kind === "line" ? known[known.length - 1] : peak;
  const every = Math.ceil(points.length / Math.max(2, Math.floor((w - LEFT) / 70)));
  const line = known.map((p, k) => `${k ? "L" : "M"}${x(p.i)},${y(p.v)}`).join("");
  const move = (i: number) => setAt(Math.max(0, Math.min(points.length - 1, i)));
  const anchor = (i: number) => (x(i) > w - 20 ? "end" : "middle");

  return (
    <div ref={ref} className="relative" style={{ height: H }}>
      {w > 0 && (
        <svg width={w} height={H} role="img" tabIndex={0} aria-label={`${label}. ${known.map((p) => `${shortDay(points[p.i].day)}: ${format(p.v)}`).slice(-14).join(", ")}`}
          className="block touch-pan-y rounded-lg" aria-describedby={id}
          onPointerMove={(e) => move(Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / slot))}
          onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (step) { e.preventDefault(); move((at ?? points.length - 1) + (at === null ? 0 : step)); }
          }}>
          {ys.map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={w} y1={y(t)} y2={y(t)} stroke="rgb(var(--c-line))" />
              <text x={LEFT - 10} y={y(t) + 4} textAnchor="end" fontSize={11} fill="rgb(var(--c-ink-faint))" className="tabular-nums">{axisFormat(t)}</text>
            </g>
          ))}
          {points.map((p, i) => (points.length - 1 - i) % every === 0 && (
            <text key={p.day} x={x(i)} y={H - 6} textAnchor={anchor(i)} fontSize={11} fill="rgb(var(--c-ink-faint))">{shortDay(p.day)}</text>
          ))}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={floor} stroke="rgb(var(--c-ink-faint))" />}
          {kind === "bar" ? known.map((p) => {
            const h = floor - y(p.v), r = Math.min(4, h, bar / 2);
            return h > 0 && (
              <motion.path key={points[p.i].day} fill={hue} opacity={at === null || at === p.i ? 1 : 0.45}
                initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.45, delay: Math.min(p.i * 0.02, 0.3), ease: [0.16, 1, 0.3, 1] }}
                style={{ originY: 1 }}
                d={`M${x(p.i) - bar / 2},${floor}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />
            );
          }) : known.length > 0 && (
            <>
              <path d={`${line}L${x(known[known.length - 1].i)},${floor}L${x(known[0].i)},${floor}z`} fill={hue} opacity={0.1} />
              <motion.path d={line} fill="none" stroke={hue} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} />
              {[mark, known.find((p) => p.i === at)].map((p, k) => p && <circle key={k} cx={x(p.i)} cy={y(p.v)} r={4.5} fill={hue} stroke="rgb(var(--c-raised))" strokeWidth={2} />)}
            </>
          )}
          {mark && at === null && mark.v > 0 && (
            <text x={anchor(mark.i) === "end" ? w : x(mark.i)} y={y(mark.v) - 9} textAnchor={anchor(mark.i)} fontSize={12} fontWeight={600} fill="rgb(var(--c-ink))">{format(mark.v)}</text>
          )}
        </svg>
      )}
      <div id={id} aria-live="polite" className="pointer-events-none absolute top-0 z-10"
        style={at === null ? { left: 0 } : { left: Math.min(Math.max(x(at), 70), w - 70), transform: "translateX(-50%)" }}>
        {at !== null && (
          <div className="whitespace-nowrap rounded-lg bg-ink px-3 py-1.5 text-center text-xs text-ground">
            <span className="opacity-75">{longDay(points[at].day)}</span>{" "}
            <b className="tabular-nums">{points[at].value === null ? "no data" : format(points[at].value!)}</b>
          </div>
        )}
      </div>
    </div>
  );
}

/** Ranked horizontal bars; each row's name and value are plain text, so nothing depends on colour. */
export function Bars({ rows, format = num }: { rows: { id: string; name: React.ReactNode; value: number; hue: string; href?: string }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="mb-1.5 flex items-baseline justify-between gap-4 text-sm">
            {r.href ? <a href={r.href} target="_blank" rel="noreferrer" className="min-w-0 truncate underline-offset-4 hover:underline">{r.name}</a> : <span className="min-w-0 truncate">{r.name}</span>}
            <span className="shrink-0 font-semibold tabular-nums">{format(r.value)}</span>
          </div>
          <div className="h-3">
            <motion.div className="h-3 rounded-r" style={{ background: r.hue, originX: 0, width: r.value > 0 ? `max(3px, ${(r.value / max) * 100}%)` : 0 }}
              initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
