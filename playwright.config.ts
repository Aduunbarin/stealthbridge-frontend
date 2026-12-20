import {defineConfig} from "@playwright/test";
import {randomBytes} from "node:crypto";

const port=3199;
const baseURL=`http://127.0.0.1:${port}`;

export default defineConfig({
 testDir:"./tests/browser",
 outputDir:"test-results",
 fullyParallel:false,
 forbidOnly:!!process.env.CI,
 retries:process.env.CI?2:0,
 workers:1,
 timeout:30_000,
 // Unlock really downloads and checks the 14 MB private payment engine in every new browser context.
 expect:{timeout:15_000},
 reporter:process.env.CI?[["line"],["html",{open:"never"}]]:[["list"],["html",{open:"never"}]],
 use:{
  baseURL,
  browserName:"chromium",
  trace:"retain-on-failure",
  screenshot:{mode:"only-on-failure",fullPage:true}
 },
 projects:[
  {
   name:"chromium-desktop",
   testMatch:[/public\.spec\.ts/,/app-screens\.spec\.ts/,/assets\.spec\.ts/,/app-motion\.spec\.ts/,/business-workspace\.spec\.ts/,/business-payouts\.spec\.ts/,/account-access\.spec\.ts/,/wallet-challenge-transaction\.spec\.ts/,/recipients-receive\.spec\.ts/,/motion-regression\.spec\.ts/,/sessions\.spec\.ts/,/private-payments\.spec\.ts/,/status\.spec\.ts/,/passkey\.spec\.ts/,/csp\.spec\.ts/,/no-engineering-detail\.spec\.ts/],
   use:{viewport:{width:1440,height:900}}
  },
  {
   name:"chromium-mobile",
   testMatch:[/public\.spec\.ts/,/motion-regression\.spec\.ts/,/status\.spec\.ts/],
   use:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}
  },
  {
   name:"chromium-reduced-motion",
   testMatch:[/reduced-motion\.spec\.ts/,/motion-regression\.spec\.ts/,/app-motion\.spec\.ts/],
   use:{viewport:{width:1280,height:800},reducedMotion:"reduce"}
  }
 ],
 webServer:{
  command:`npm run start -- --hostname 127.0.0.1 --port ${port}`,
  url:baseURL,
  reuseExistingServer:false,
  timeout:120_000,
  stdout:"pipe",
  stderr:"pipe",
  env:{
   // Unique per-test-server secret; never reused for production sessions.
   STEALTHBRIDGE_WEB_SESSION_SECRET:randomBytes(48).toString("hex"),
   STEALTHBRIDGE_API_URL:""
  }
 }
});
