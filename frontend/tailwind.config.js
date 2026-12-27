/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#172033",
        sidebar: "#101827",
        surface: "#243247",
        "surface-soft": "#1e2a3d",
        "surface-hover": "#2c3c55",
        line: "#334561",
        "ink-muted": "#B8C2D1",
        gold: {
          300: "#FCD34D",
          400: "#FBBF24",
          500: "#F59E0B",
          600: "#D97706",
          700: "#B45309",
        },
        navy: {
          950: "#101827",
          900: "#172033",
          800: "#243247",
          700: "#2e3e57",
          600: "#3b4f6e",
        },
        pitch: {
          400: "#34D399",
          500: "#10B981",
          600: "#059669",
        },
        live: {
          400: "#F87171",
          500: "#EF4444",
          600: "#DC2626",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
      boxShadow: {
        card: "0 8px 24px -10px rgba(8, 12, 22, 0.55)",
        "card-hover": "0 12px 28px -10px rgba(8, 12, 22, 0.7)",
        gold: "0 4px 16px -4px rgba(245, 158, 11, 0.35)",
      },
    },
  },
  plugins: [],
};
