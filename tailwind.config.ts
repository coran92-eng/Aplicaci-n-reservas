import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Panel de sala (dic 2026): colores de la marca de Corte de Manga (los de la carta)
        // y un color por estado, siempre el mismo en Ahora, Plano y Planning.
        cdm: {
          verde: "#1E3A2B", // cabecera, pestaña activa y botón principal
          verdeHover: "#2A4D3A",
          tinta: "#17231C", // texto principal
          gris: "#56615B", // texto secundario (≥ 5:1 sobre el fondo)
          linea: "#DCD2C0", // bordes
          fondo: "#F5F0E6", // fondo de página
          crema: "#F3ECDF",
          cobre: "#9A6532",
          cobreClaro: "#C99A62",
          arriba: "#F1E7D7", // fondo de la planta de arriba en el planning
          arribaFuerte: "#E4D3B8",
        },
        llega: { fondo: "#FFF3D1", borde: "#E3B341", fuerte: "#B87900", texto: "#6B4800" },
        tarde: { fondo: "#FDE7E4", borde: "#E0645A", fuerte: "#C5281C", texto: "#8E1A12" },
        sentado: { fondo: "#E4EEFA", borde: "#7DA5D6", fuerte: "#2F68AD", texto: "#1B467D" },
        libre: { fondo: "#E2F2E8", borde: "#79B892", fuerte: "#2D7F4F", texto: "#1A5634" },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        heading: ["var(--font-syne)", "system-ui", "sans-serif"],
        cdm: ["var(--font-cdm)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
};

export default config;
