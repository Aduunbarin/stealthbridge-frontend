import {expect,test,type Page} from "@playwright/test";

// Keep successful-run evidence for the public motion audit in CI.
test.use({video:"on",trace:"on"});

const PATHS=["/","/send","/business","/developers","/privacy"];
const scrollToEnd=async(page:Page)=>{
 for(let i=0;i<60&&!(await page.evaluate(()=>innerHeight+scrollY>=document.body.scrollHeight-4));i++){await page.mouse.wheel(0,600);await page.waitForTimeout(60);}
 await page.waitForTimeout(1000);
};

test("each hero intro finishes visible, sections reveal, no errors or overflow",async({page},info)=>{
 test.setTimeout(90_000); // Five public routes plus scroll-reveal checks across mobile/reduced-motion projects.
 const errors:string[]=[];
 page.on("pageerror",err=>errors.push(err.message));
 const reduced=info.project.name==="chromium-reduced-motion";
 for(const path of PATHS){
  await page.goto(path);
  await expect(page.getByRole("heading",{level:1})).toBeVisible();
  await page.waitForTimeout(1600);
  expect(await page.evaluate(()=>document.documentElement.classList.contains("js-motion"))).toBe(!reduced);
  // Poll rather than trust one fixed wait: CI runners are slower than a laptop, and the intro must still finish visible.
  for(const node of await page.locator("[data-intro],[data-m]").all())
   await expect.poll(()=>node.evaluate(n=>Number(getComputedStyle(n).opacity)),{message:path,timeout:8000}).toBeGreaterThanOrEqual(0.99);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),path).toBeLessThanOrEqual(2);
  await scrollToEnd(page);
  for(const node of await page.locator("[data-reveal]").all())
   await expect.poll(()=>node.evaluate(n=>Number(getComputedStyle(n).opacity)),{message:path,timeout:8000}).toBeGreaterThanOrEqual(0.99);
 }
 expect(errors).toEqual([]);
});

test("ScrollTriggers do not pile up when navigating between pages",async({page},info)=>{
 test.skip(info.project.name==="chromium-reduced-motion","no ScrollTriggers with reduced motion");
 await page.goto("/");
 await page.waitForFunction(()=>typeof window.__sbScrollTriggers==="function");
 const counts:number[]=[];
 for(let lap=0;lap<2;lap++){
  for(const [label,path] of [["Personal","/send"],["Business","/business"],["Developers","/developers"],["Privacy","/privacy"]]){
   const menu=page.getByRole("button",{name:"Open menu"});
   if(await menu.isVisible())await menu.click();
   await page.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:label,exact:true}).click();
   await expect(page).toHaveURL(new RegExp(path+"$"));
   await page.waitForTimeout(400);
  }
  counts.push(await page.evaluate(()=>window.__sbScrollTriggers!()));
 }
 expect(counts[1]).toBe(counts[0]);
 expect(counts[1]).toBeLessThan(40);
});

test("changing reduced-motion preference cleans up active motion",async({page},info)=>{
 test.skip(info.project.name==="chromium-reduced-motion","starts with reduced motion");
 await page.goto("/");
 await page.waitForFunction(()=>typeof window.__sbScrollTriggers==="function");
 await expect.poll(()=>page.evaluate(()=>window.__sbScrollTriggers!())).toBeGreaterThan(0);
 await page.emulateMedia({reducedMotion:"reduce"});
 await expect.poll(()=>page.evaluate(()=>window.__sbScrollTriggers!())).toBe(0);
 await expect(page.getByRole("heading",{level:1})).toBeVisible();
 await page.emulateMedia({reducedMotion:"no-preference"});
 await expect.poll(()=>page.evaluate(()=>window.__sbScrollTriggers!())).toBeGreaterThan(0);
});
