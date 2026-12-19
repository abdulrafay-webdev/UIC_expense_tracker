import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        uic: {
          green: {
            50: "#eef6f1",
            100: "#d6eadc",
            200: "#b0d5bc",
            300: "#7eb894",
            400: "#4f976d",
            500: "#2b794f",
            600: "#195f3c",
            700: "#0f5132",
            800: "#0b3d26",
            900: "#082b1b",
          },
          gold: {
            50: "#faf5e8",
            100: "#f2e5c2",
            200: "#e5cb89",
            300: "#d4ad4d",
            400: "#c29632",
            500: "#b8892d",
            600: "#966d20",
            700: "#745218",
          },
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 3px 0 rgba(15, 81, 50, 0.06), 0 1px 2px -1px rgba(15, 81, 50, 0.04)",
        elevated: "0 8px 24px -6px rgba(15, 81, 50, 0.12), 0 2px 6px -2px rgba(15, 81, 50, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
