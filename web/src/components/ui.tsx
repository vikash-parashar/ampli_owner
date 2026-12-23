"use client";
import clsx from "clsx";
import { motion } from "framer-motion";
import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import type { Change } from "@/lib/format";
import { color, PRODUCTS } from "@/lib/format";

export function Title({ children, sub, action }: { children: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{children}</h1>
        {sub && <p className="mt-2 max-w-[60ch] text-ink-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** Slides in when it scrolls into view. */
export function Card({ title, note, action, className, children }: { title?: string; note?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <motion.section className={clsx("card", className)} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -40px" }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
      {title && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold tracking-tight">{title}</h2>{note && <p className="mt-0.5 text-sm text-ink-muted">{note}</p>}</div>
          {action}
        </div>
      )}
      {children}
    </motion.section>
  );
}

export function Delta({ change, none = "No earlier data" }: { change: Change | null; none?: string }) {
  if (!change) return <span className="text-xs text-ink-faint">{none}</span>;
  const Icon = change.dir > 0 ? ArrowUp : change.dir < 0 ? ArrowDown : ArrowRight;
  return (
    <span className={clsx("inline-flex items-center gap-1 text-xs font-semibold tabular-nums", change.dir > 0 ? "text-good" : change.dir < 0 ? "text-bad" : "text-ink-muted")}>
      <Icon size={13} aria-hidden />{change.text}
    </span>
  );
}

export function Tag({ product }: { product: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-muted">
      <span className="size-2 rounded-full" style={{ background: color(product) }} />{PRODUCTS[product] ?? product}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="grid min-h-40 place-content-center gap-1 rounded-xl bg-sunk px-6 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mx-auto max-w-[44ch] text-sm text-ink-muted">{children}</div>}
    </div>
  );
}

export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="no-print flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={clsx("h-10 rounded-full border px-4 text-sm font-medium transition-colors", value === o.id ? "border-ink bg-ink text-ground" : "border-line text-ink-muted hover:text-ink")}>
          {o.name}
        </button>
      ))}
    </div>
  );
}
