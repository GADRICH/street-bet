import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// With VITE_ADSENSE_CLIENT set, adds Google's script to <head> (also how Google verifies the site) and writes /ads.txt.
function adsense(client) {
  if (!client) return null;
  if (!/^ca-pub-\d+$/.test(client)) throw new Error("VITE_ADSENSE_CLIENT must look like ca-pub-1234567890123456");
  return {
    name: "adsense",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { name: "google-adsense-account", content: client }, injectTo: "head" },
      { tag: "script", attrs: { async: true, src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`, crossorigin: "anonymous" }, injectTo: "head" },
    ],
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "ads.txt", source: `google.com, ${client.slice(3)}, DIRECT, f08c47fec0942fa0\n` });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), adsense(loadEnv(mode, process.cwd()).VITE_ADSENSE_CLIENT)],
  server: { port: 5173, proxy: { "/api": "http://localhost:5000" } },
}));
