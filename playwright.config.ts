import { execSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

// Point the dev server at local Supabase when it is running, so the household
// test can sign in two people. With Supabase stopped, the app keeps using the
// browser account and the older tests still run.
function supabaseBrowserEnv(): NodeJS.ProcessEnv {
  try {
    const out = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const value = (name: string) => {
      const match = out.match(new RegExp(`^${name}=(?:"([^"]*)"|([^\\s#]*))`, "m"));
      return match?.[1] ?? match?.[2] ?? "";
    };
    const url = value("API_URL");
    const key = value("ANON_KEY");
    if (!url || !key) return {};
    return { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key };
  } catch {
    return {};
  }
}

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:5173",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] }, testMatch: /bookmarklet\.spec\.ts/ },
    { name: "webkit-iphone", use: { ...devices["iPhone 13"] }, testMatch: /bookmarklet\.spec\.ts/ },
  ],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: false,
    timeout: 120_000,
    env: { ...process.env, ...supabaseBrowserEnv() },
  },
});
