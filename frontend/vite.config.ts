import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig(({ mode }) => {
  const envDir = fileURLToPath(new URL("..", import.meta.url));
  const target =
    loadEnv(mode, envDir, "VITE_").VITE_API_URL || "http://127.0.0.1:3000";
  const proxy = { "/api": { target, changeOrigin: true } };
  return {
    envDir,
    plugins: [react(), tailwindcss()],
    server: { proxy },
    preview: { proxy },
  };
});
