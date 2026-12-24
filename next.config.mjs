
const nextConfig = {
  distDir: process.env.FOLIO_DIST_DIR || (process.env.FOLIO_PREVIEW === "1" ? ".next-ui-preview" : ".next"),
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
