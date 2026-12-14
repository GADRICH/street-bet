// Runs after "vite build": puts the landing page's HTML into dist/index.html so search engines and link previews can read it without JavaScript.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "vite";

Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem() {}, removeItem() {} }, configurable: true });
await build({ logLevel: "warn", build: { ssr: "src/landing.jsx", outDir: "dist-ssr", copyPublicDir: false, emptyOutDir: true } });
const { html } = await import("./dist-ssr/landing.js");
rmSync("dist-ssr", { recursive: true });

const page = readFileSync("dist/index.html", "utf8");
if (!page.includes("<!--landing-->")) throw new Error("index.html lost its <!--landing--> marker");
writeFileSync("dist/index.html", page.replace("<!--landing-->", () => html));
console.log("Landing page HTML added to dist/index.html");
