import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[/\\]node_modules[/\\](?:leaflet|react-leaflet)[/\\]/.test(id)) return "maps";
          if (/[/\\]node_modules[/\\](?:recharts|d3-[^/\\]+)[/\\]/.test(id)) return "charts";
          if (id.includes("@tanstack")) return "query";
          if (id.includes("react-router")) return "router";
          if (/[/\\]node_modules[/\\](?:react|react-dom)[/\\]/.test(id)) return "react";
          return undefined;
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3001"
    }
  }
});
