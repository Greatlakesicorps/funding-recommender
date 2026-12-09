import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // The Cloudflare release serves the application from the site root.
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
});
