/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        niptei: { navy: "#0b1f3a", blue: "#1d4ed8", gold: "#b45309" },
        // Command design system (flagship pass, Dec 12, 2026):
        // the tokens of the founder-approved Command Center
        // design — near-black navy ground, slate cards, sky
        // accents, gold for the primary action and the
        // needs-founder state. One token set for every command
        // surface; later passes (client portal, attorney /
        // professional dashboards, storefronts) build on these
        // same names, never a second palette.
        cmd: {
          bg: "#060b18",
          bg2: "#0a1428",
          card: "#111c31",
          card2: "#16233e",
          card3: "#1b2c4d",
          line: "#243656",
          line2: "#2f4a73",
          sky: "#38bdf8",
          sky2: "#0ea5e9",
          teal: "#2dd4bf",
          gold: "#fbbf24",
          rose: "#fb7185",
          green: "#34d399",
        },
      },
      fontFamily: {
        // Monospace figures — dollars, dates, counts — so
        // numbers line up in columns and read at a glance.
        figure: [
          '"SFMono-Regular"',
          "ui-monospace",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        cmd: "0 12px 32px rgba(2, 6, 17, 0.45)",
        "cmd-sm": "0 2px 10px rgba(2, 6, 17, 0.35)",
      },
    },
  },
  plugins: [],
};
