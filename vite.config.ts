import react from "@vitejs/plugin-react"
import path from "path"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    // The API (server/) runs on 4000. Proxying keeps the browser on one origin,
    // so the session cookie and image URLs work without CORS in development.
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
})
