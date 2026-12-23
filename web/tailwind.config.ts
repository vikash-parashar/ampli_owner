import type { Config } from "tailwindcss";

const c = (v: string) => `rgb(var(--c-${v}) / <alpha-value>)`;

/** Same tokens as ampliapps.in (day / night), plus one colour per app for charts. */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ground: c("ground"), raised: c("raised"), sunk: c("sunk"), line: c("line"),
        ink: { DEFAULT: c("ink"), muted: c("ink-muted"), faint: c("ink-faint") },
        brand: { DEFAULT: "#e11d48", ink: c("brand-ink") },
        good: c("good"), bad: c("bad"),
      },
      fontFamily: {
        sans: ["Inter Variable", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["Space Grotesk Variable", "ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
