/** @type {import('tailwindcss').Config} */
/*
 * Better Life tokens. Powered by RGB-triplet CSS variables in styles/global.css
 * so both light and dark themes switch dynamically across Web, Android, and iOS
 * (including inside native Modal portals) while keeping Tailwind opacity modifiers.
 * `white` remains a true light color for text/icons on solid accent or media overlays.
 */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
  ],
  darkMode: "class",
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        // True light color preserved for text/icons over solid emerald/danger/photo surfaces.
        white: "#fbfdfc",
        canvas: "rgb(var(--bl-canvas) / <alpha-value>)",
        card: {
          DEFAULT: "rgb(var(--bl-card) / <alpha-value>)",
          2: "rgb(var(--bl-card-2) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--bl-ink) / <alpha-value>)",
          2: "rgb(var(--bl-ink-2) / <alpha-value>)",
        },
        selected: {
          DEFAULT: "rgb(var(--bl-selected) / <alpha-value>)",
          line: "rgb(var(--bl-selected-line) / <alpha-value>)",
        },
        muted: "rgb(var(--bl-muted) / <alpha-value>)",
        line: {
          DEFAULT: "rgb(var(--bl-line) / <alpha-value>)",
          2: "rgb(var(--bl-line-2) / <alpha-value>)",
        },

        // Blocks: filled tiles for meal slots and macro segments.
        block: {
          mist: "rgb(var(--bl-block-mist) / <alpha-value>)",
          amber: "rgb(var(--bl-block-amber) / <alpha-value>)",
          "amber-bg": "rgb(var(--bl-block-amber-bg) / <alpha-value>)",
          "amber-fg": "rgb(var(--bl-block-amber-fg) / <alpha-value>)",
          "on-amber": "rgb(var(--bl-block-on-amber) / <alpha-value>)",
          mint: "rgb(var(--bl-block-mint) / <alpha-value>)",
          "on-mint": "rgb(var(--bl-block-on-mint) / <alpha-value>)",
        },

        // Status
        good: {
          DEFAULT: "rgb(var(--bl-good) / <alpha-value>)",
          soft: "rgb(var(--bl-good-soft) / <alpha-value>)",
        },
        bad: {
          DEFAULT: "rgb(var(--bl-bad) / <alpha-value>)",
          soft: "rgb(var(--bl-bad-soft) / <alpha-value>)",
          solid: "rgb(var(--bl-bad-solid) / <alpha-value>)",
        },
        "on-bad-solid": "rgb(var(--bl-on-bad-solid) / <alpha-value>)",
        warn: {
          DEFAULT: "rgb(var(--bl-warn) / <alpha-value>)",
          soft: "rgb(var(--bl-warn-soft) / <alpha-value>)",
        },
        info: {
          DEFAULT: "rgb(var(--bl-info) / <alpha-value>)",
          soft: "rgb(var(--bl-info-soft) / <alpha-value>)",
        },

        primary: {
          DEFAULT: "rgb(var(--bl-primary) / <alpha-value>)",
          dark: "rgb(var(--bl-primary-dark) / <alpha-value>)",
          light: "rgb(var(--bl-primary-light) / <alpha-value>)",
          subtle: "rgb(var(--bl-primary) / 0.1)",
          text: "rgb(var(--bl-primary-text) / <alpha-value>)",
        },
        "on-primary": "rgb(var(--bl-on-primary) / <alpha-value>)",
        secondary: {
          DEFAULT: "rgb(var(--bl-card-2) / <alpha-value>)",
          soft: "rgb(var(--bl-card-2) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--bl-primary) / <alpha-value>)",
          sage: "rgb(var(--bl-accent-sage) / <alpha-value>)",
          "sage-dark": "rgb(var(--bl-accent-sage-dark) / <alpha-value>)",
          amber: "rgb(var(--bl-accent-amber) / <alpha-value>)",
        },
        neutral: {
          dark: "rgb(var(--bl-neutral-dark) / <alpha-value>)",
          muted: "rgb(var(--bl-muted) / <alpha-value>)",
          border: "rgb(var(--bl-line-2) / <alpha-value>)",
          "border-light": "rgb(var(--bl-line) / <alpha-value>)",
          bg: "rgb(var(--bl-canvas) / <alpha-value>)",
        },
      },
      fontFamily: {
        regular: ["Urbanist-Regular"],
        medium: ["Urbanist-Medium"],
        semibold: ["Urbanist-SemiBold"],
        bold: ["Urbanist-Bold"],
        extrabold: ["Urbanist-ExtraBold"],
        black: ["Urbanist-ExtraBold"],
      },
      borderRadius: {
        sm: "8px",
        md: "12px",
        lg: "16px",
        xl: "20px",
        "2xl": "24px",
      },
    },
  },
  plugins: [],
};
