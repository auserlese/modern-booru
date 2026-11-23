// Loads the app once so the dev server has transformed its modules before a timed script starts.
import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage();

await page.goto(process.env.E2E_BASE_URL ?? "http://localhost:5173", { waitUntil: "networkidle", timeout: 120_000 });
await browser.close();
