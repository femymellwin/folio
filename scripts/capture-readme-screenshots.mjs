import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Serve only the existing fictional export. Never visit the connected application,
// load its cookies, read account data, or allow external provider requests.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scenes = path.join(root, "folio-launch/02-product-demo");
const output = path.join(root, "docs/screenshots");
const types = { ".html": "text/html", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png" };
const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://127.0.0.1");
    const file = path.resolve(scenes, "." + decodeURIComponent(url.pathname));
    if (!file.startsWith(scenes + path.sep) || !types[path.extname(file)]) {
      response.writeHead(404).end(); return;
    }
    response.writeHead(200, { "Content-Type": types[path.extname(file)], "Cache-Control": "no-store" });
    response.end(await fs.readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "reduce" });
  await context.route("**/*", route => {
    const url = route.request().url();
    return url.startsWith(origin + "/") || url.startsWith("data:") ? route.continue() : route.abort();
  });
  await fs.mkdir(output, { recursive: true });
  for (const [scene, name] of [["01-overview", "overview"], ["02-daily-scrum", "daily-scrum"], ["03-work-board", "work-board"], ["06-issue-detail", "ticket-details"]]) {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/screens/${scene}.html`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.FOLIO_DEMO_READY === true);
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ path: path.join(root, "src/app/color-lift.css") });
    await page.screenshot({ path: path.join(output, name + ".png"), fullPage: false, animations: "disabled", caret: "hide" });
    if (errors.length) throw new Error(`Scene ${scene}: ${errors.join("; ")}`);
    console.log(`Captured fictional scene: ${name}.png`);
    await page.close();
  }
  await context.close();
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
