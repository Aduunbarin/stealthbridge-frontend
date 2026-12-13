import {expect,test} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";

// Runs under normal motion (chromium-desktop) and prefers-reduced-motion (chromium-reduced-motion).
test("the app shell settles visible with no overflow, and honours the motion preference",async({page})=>{
 await signIn(page);
 await page.route("https://horizon-testnet.stellar.org/**",()=>new Promise(()=>{})); // keep the skeleton on screen
 const reduced=await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
 for(const path of ["/app","/app/send","/app/shield","/app/receive","/app/activity","/app/settings"]){
  await page.goto(path);
  const enter=page.locator(".sb-page-enter");
  await expect(enter).toBeVisible();
  // After the 220ms entrance the content is fully opaque and in place.
  await expect.poll(()=>enter.evaluate(n=>{const s=getComputedStyle(n);return s.opacity+"|"+s.transform;}),{message:path}).toMatch(/^1\|(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),path).toBeLessThanOrEqual(1);
  const name=await enter.evaluate(n=>getComputedStyle(n).animationName);
  if(reduced)expect(name,path).toBe("none");
 }
 await page.goto("/app");
 const skeleton=page.getByTestId("balance-skeleton").locator(".sb-skeleton").first();
 await expect(skeleton).toBeVisible();
 const anim=await skeleton.evaluate(n=>{const s=getComputedStyle(n);return {iterations:s.animationIterationCount,duration:parseFloat(s.animationDuration)};});
 if(reduced){expect(anim.iterations).toBe("1");expect(anim.duration).toBeLessThan(0.01);}
 else expect(anim.iterations).toBe("infinite");
 // Step changes in the send flow are visible straight away either way.
 await page.goto("/app/send");
 await page.getByRole("textbox",{name:"Who are you paying?"}).fill("GAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB7JZX");
 await page.getByRole("button",{name:"Continue"}).click();
 await expect(page.getByRole("textbox",{name:"How much?"})).toBeVisible();
});
