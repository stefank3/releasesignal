import { defineConfig } from "@playwright/test";

const executablePath = process.env.RS_CHECKOUT_CHROMIUM_PATH;

export default defineConfig({
  testDir: "./synthetic-checkout-proof",
  workers: 1,
  retries: 0,
  use: {
    browserName: "chromium",
    trace: "on",
    launchOptions: executablePath ? { executablePath } : {},
  },
});
