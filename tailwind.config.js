/** @type {import('tailwindcss').Config} */

// Identidade Visual Briffy (Manual v1.0): terracota + neutros quentes de papel e grafite.
// As paletas antigas (slate, purple, emerald, amber, rose...) foram redirecionadas para as cores
// do manual, assim as telas existentes já usam a identidade nova sem trocar cada classe.

const terracotta = {
    50: '#FDF5F3', 100: '#FCE8E3', 200: '#FAD3C9', 300: '#F5B2A1', 400: '#EC846B',
    500: '#E06244', 600: '#C84628', 700: '#A6361D', 800: '#892F1C', 900: '#722B1C', 950: '#4A1A10',
};

// Grafite/carvão quente (modo escuro "Prancheta"): 950 fundo, 900 superfície, 800 sutil, 700 borda
const graphite = {
    50: '#F7F5F0', 100: '#F3F0EA', 200: '#E4DFD6', 300: '#CBC5BA', 400: '#A39D93',
    500: '#8A847A', 600: '#5C5852', 700: '#35312D', 800: '#272421', 900: '#1E1C1A', 950: '#141312',
};

// Estado: Pago (oliva)
const olive = {
    50: '#E6F2E9', 100: '#CDE6D4', 200: '#A6D4B2', 300: '#86CA97', 400: '#68C180',
    500: '#46A562', 600: '#2F7F45', 700: '#2A6B3B', 800: '#235A32', 900: '#1C4528', 950: '#172B1D',
};

// Estado: Pendente (ocre)
const ochre = {
    50: '#FDF2D6', 100: '#FAE6B0', 200: '#F4D182', 300: '#EEC062', 400: '#E8B044',
    500: '#CF9324', 600: '#A97510', 700: '#8A5A00', 800: '#6E4806', 900: '#4F360C', 950: '#2D220E',
};

// Estado: Atrasado (carmim) - diferente do terracota
const crimson = {
    50: '#FDECEB', 100: '#FBD5D2', 200: '#F7B0AB', 300: '#F48D86', 400: '#F26B63',
    500: '#E0473F', 600: '#C2302A', 700: '#A8201A', 800: '#861B16', 900: '#5E1A16', 950: '#301514',
};

// Informação (tinta azul-acinzentada, sem neon)
const ink = {
    50: '#EEF3F6', 100: '#D9E4EB', 200: '#B5CAD7', 300: '#8FAFC2', 400: '#6F96AD',
    500: '#557E97', 600: '#43657A', 700: '#365163', 800: '#2B414F', 900: '#22333E', 950: '#162129',
};

const radius = {
    none: '0', sm: '4px', DEFAULT: '4px', md: '6px', lg: '6px', xl: '8px', '2xl': '8px', '3xl': '10px', full: '9999px',
};

export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        borderRadius: radius,
        // Sem vidro fosco: o manual troca desfoque por borda nítida de 1 px
        backdropBlur: { none: '0', sm: '0', DEFAULT: '0', md: '0', lg: '0', xl: '0', '2xl': '0', '3xl': '0' },
        extend: {
            colors: {
                primary: 'var(--primary-color)',
                terracotta,
                paper: graphite,
                slate: graphite, gray: graphite, zinc: graphite, neutral: graphite, stone: graphite,
                purple: terracotta, violet: terracotta, indigo: terracotta, fuchsia: terracotta, pink: terracotta,
                emerald: olive, green: olive, lime: olive,
                amber: ochre, yellow: ochre, orange: ochre,
                rose: crimson, red: crimson,
                blue: ink, sky: ink, cyan: ink, teal: ink,
            },
            fontFamily: {
                sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
                display: ['"Bricolage Grotesque"', '"IBM Plex Sans"', 'system-ui', 'sans-serif'],
            },
            fontWeight: {
                // Bricolage/Plex vão até 700: "black" vira bold (o manual pede hierarquia sem peso pesado)
                extrabold: '700',
                black: '700',
            },
            boxShadow: {
                // Sombras contidas; a separação vem das bordas
                sm: '0 1px 1px rgba(20,19,18,0.06)',
                DEFAULT: '0 1px 2px rgba(20,19,18,0.08)',
                md: '0 1px 2px rgba(20,19,18,0.10)',
                lg: '0 2px 4px rgba(20,19,18,0.12)',
                xl: '0 4px 10px rgba(20,19,18,0.16)',
                '2xl': '0 8px 20px rgba(20,19,18,0.22)',
            },
        },
    },
    plugins: [],
}
