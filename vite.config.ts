import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import http from "node:http";
import { createServer } from "./api/index";

// Express runs on a plain HTTP port separately from Vite.
// Vite proxies /api/* to it — the browser only ever talks to localhost:8080.
// Vercel is unaffected (it always terminates HTTPS at the edge).
const API_PORT = 8081;

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
    proxy: {
      "/api": {
        target: `http://localhost:${API_PORT}`,
        changeOrigin: true,
        secure: false,
      },
    },
    fs: {
      allow: [".", "./client", "./shared"],
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "server/**"],
    },
  },
  build: {
    outDir: "dist",
  },
  plugins: [react(), expressPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./client"),
      "@shared": path.resolve(__dirname, "./shared"),
      "@tonatiuh19/gomez-deploy": path.resolve(
        __dirname,
        "./packages/deploy/src/index.ts",
      ),
      "@tonatiuh19/gomez-ui": path.resolve(
        __dirname,
        "./packages/ui/src/index.ts",
      ),
    },
  },
}));

function expressPlugin(): Plugin {
  return {
    name: "express-plugin",
    apply: "serve",
    configureServer() {
      const app = createServer();
      http.createServer(app).listen(API_PORT, () => {
        console.log(`✅ Express API → http://localhost:${API_PORT}`);
      });
    },
  };
}
