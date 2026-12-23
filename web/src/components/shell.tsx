"use client";
import clsx from "clsx";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { FileText, GitCompareArrows, House, Megaphone, Moon, Settings, Sun, TrendingUp } from "lucide-react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "./store";
import { Login } from "./login";
import { when } from "@/lib/format";

const NAV = [
  { href: "/", name: "Home", icon: House },
  { href: "/report/", name: "Report", icon: FileText },
  { href: "/compare/", name: "Compare", icon: GitCompareArrows },
  { href: "/growth/", name: "Growth", icon: TrendingUp },
  { href: "/marketing/", name: "Marketing", icon: Megaphone },
  { href: "/settings/", name: "Settings", icon: Settings },
];

function ThemeButton() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  const flip = () => {
    const t = dark ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    localStorage.setItem("ampli-theme", t);
    setDark(!dark);
  };
  return (
    <button onClick={flip} className="grid size-11 place-items-center rounded-full hover:bg-sunk" aria-label={dark ? "Switch to day look" : "Switch to night look"}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

function Problem({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div role="alert" className="card mb-6 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm">{text}</p>
      <button className="btn btn-line" onClick={retry}>Try again</button>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { signedIn, days, setDays, report, error, loading, reload } = useStore();
  const here = usePathname();
  const active = (href: string) => (here.endsWith("/") ? here : `${here}/`) === href;

  if (signedIn === null) {
    return <main className="mx-auto max-w-md px-4 pt-24">{error && <Problem text={error} retry={reload} />}</main>;
  }
  if (!signedIn) return <Login />;

  const synced = report?.sources.youtube.last_sync_at;
  const usesRange = !active("/settings/") && !active("/growth/");
  return (
    <MotionConfig reducedMotion="user">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-raised focus:px-4 focus:py-2">Skip to content</a>
      <div className="mx-auto flex max-w-[1240px]">
        <aside className="no-print sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-1 px-4 py-6 lg:flex">
          <Brand />
          <nav aria-label="Main" className="mt-8 flex flex-col gap-1">
            {NAV.map(({ href, name, icon: Icon }) => (
              <NextLink key={href} href={href} aria-current={active(href) ? "page" : undefined}
                className={clsx("relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium", active(href) ? "text-ink" : "text-ink-muted hover:text-ink")}>
                {active(href) && <motion.span layoutId="nav" className="absolute inset-0 rounded-xl border border-line bg-raised" transition={{ duration: 0.2 }} />}
                <Icon size={18} className={clsx("relative", active(href) && "text-brand-ink")} /><span className="relative">{name}</span>
              </NextLink>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1 px-4 pb-28 pt-4 sm:px-6 lg:pb-12 lg:pt-6">
          <header className="mb-6 flex items-center justify-between gap-3">
            <div className="lg:hidden"><Brand small /></div>
            <p className="hidden text-sm text-ink-muted lg:block">{synced ? `Last updated ${when(synced)}` : ""}</p>
            <div className="no-print flex items-center gap-1">
              {usesRange && (
                <div role="group" aria-label="Period" className="flex rounded-full border border-line bg-raised p-0.5">
                  {[7, 30, 90].map((n) => (
                    <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}
                      className={clsx("h-10 rounded-full px-3 text-sm font-medium tabular-nums", days === n ? "bg-ink text-ground" : "text-ink-muted hover:text-ink")}>
                      {n}<span className="hidden sm:inline"> days</span><span className="sm:hidden" aria-label=" days">d</span>
                    </button>
                  ))}
                </div>
              )}
              <ThemeButton />
              <NextLink href="/settings/" aria-label="Settings" className="grid size-11 place-items-center rounded-full hover:bg-sunk lg:hidden"><Settings size={18} /></NextLink>
            </div>
          </header>

          <main id="main" aria-busy={loading}>
            {error && <Problem text={error} retry={reload} />}
            {report ? (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={here} initial={{ opacity: 0, y: 8 }} animate={{ opacity: loading ? 0.6 : 1, y: 0 }} transition={{ duration: 0.2 }}>{children}</motion.div>
              </AnimatePresence>
            ) : !error && <Skeleton />}
          </main>
        </div>
      </div>

      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-raised pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.slice(0, 5).map(({ href, name, icon: Icon }) => (
          <NextLink key={href} href={href} aria-current={active(href) ? "page" : undefined}
            className={clsx("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active(href) ? "text-brand-ink" : "text-ink-muted")}>
            <Icon size={20} />{name}
          </NextLink>
        ))}
      </nav>
    </MotionConfig>
  );
}

export function Brand({ small }: { small?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" width={32} height={32} className="rounded-lg" />
      <span className={small ? "hidden min-[420px]:inline" : ""}>Ampli Agency</span>
    </span>
  );
}

function Skeleton() {
  return (
    <div aria-label="Loading your numbers" className="animate-pulse space-y-4">
      <div className="h-10 w-64 rounded-xl bg-sunk" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-32 rounded-2xl bg-sunk" />)}</div>
      <div className="h-72 rounded-2xl bg-sunk" />
    </div>
  );
}
