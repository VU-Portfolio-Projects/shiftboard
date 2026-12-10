// Tailwind through PostCSS, so the same pipeline runs under Turbopack (dev) and
// webpack (production build). A Turbopack-only loader leaves the webpack build unstyled.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
