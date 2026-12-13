import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://127.0.0.1:5545/mn/" },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 5545 --strictPort --bypass-lock",
    url: "http://127.0.0.1:5545/mn/",
  },
  projects: [
    { name: "Desktop", use: { browserName: "chromium" } },
    {
      name: "Mobile WebKit",
      use: {
        browserName: "webkit",
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
