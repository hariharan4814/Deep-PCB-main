import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";

const env = loadEnv(process.env["NODE_ENV"] ?? "development", process.cwd(), "VITE_");
const backendOrigin = (
  process.env["VITE_BACKEND_ORIGIN"] ||
  env["VITE_BACKEND_ORIGIN"] ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    server: {
      host: "127.0.0.1",
      port: 8080,
      proxy: {
        "/api": { target: backendOrigin, changeOrigin: false },
        "/media": { target: backendOrigin, changeOrigin: false },
        "/static": { target: backendOrigin, changeOrigin: false },
      },
    },
  },
});
