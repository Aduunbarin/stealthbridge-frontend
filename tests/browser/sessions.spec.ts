import {expect,test} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";

const now=Math.floor(Date.now()/1000);
const items=[
 {session_id:"6f1c3b5e-2d4a-4c8e-9b7a-1f2e3d4c5b6a",label:"Chrome on Linux",created_at_unix:now-600,last_seen_unix:now-60,expires_at_unix:now+6600,current:true},
 {session_id:"0a9b8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d",label:"Safari on iOS",created_at_unix:now-3600,last_seen_unix:now-1800,expires_at_unix:now+3600,current:false},
];

test("settings lists sessions and signs out everywhere",async({page})=>{
 await signIn(page);
 let revokeBody:unknown=null;
 await page.route("**/api/account/sessions",async route=>{
  if(route.request().method()==="GET")return route.fulfill({json:{items}});
  revokeBody=route.request().postDataJSON();
  // As the real route does: the response also clears this browser's session cookie.
  return route.fulfill({json:{revoked:2},headers:{"set-cookie":"sb_user_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict"}});
 });
 await page.route("**/api/auth/logout",route=>route.fulfill({json:{authenticated:false}}));
 await page.goto("/app/settings#sessions");
 const list=page.getByRole("list",{name:"Active sessions"});
 await expect(list.getByText("Chrome on Linux")).toBeVisible();
 await expect(list.getByText("Safari on iOS")).toBeVisible();
 await expect(list.getByText("This device")).toHaveCount(1);
 await page.getByRole("button",{name:"Sign out everywhere"}).click();
 await expect(page).toHaveURL(/\/login$/);
 expect(revokeBody).toEqual({action:"revoke_all"});
});

test("sessions that can't load show an error with retry and keep this-device sign-out",async({page})=>{
 await signIn(page);
 let calls=0;
 await page.route("**/api/account/sessions",route=>{calls++;return calls===1?route.fulfill({status:503,json:{code:"UNAVAILABLE"}}):route.fulfill({json:{items}});});
 await page.goto("/app/settings#sessions");
 await expect(page.getByText("We couldn't load your sessions.")).toBeVisible();
 await expect(page.getByRole("button",{name:"Sign out everywhere"})).toBeDisabled();
 await expect(page.getByRole("button",{name:"Sign out on this device"})).toBeEnabled();
 await page.locator("#sessions").getByRole("button",{name:"Try again"}).click();
 await expect(page.getByRole("list",{name:"Active sessions"}).getByText("Safari on iOS")).toBeVisible();
});

test("a signed-out-everywhere POST needs a same-origin, exact body",async({page})=>{
 await signIn(page);
 const origin=new URL(page.url()).origin;
 expect((await page.request.post("/api/account/sessions",{data:{action:"revoke_all"},headers:{origin:"https://evil.example"}})).status()).toBe(403);
 expect((await page.request.post("/api/account/sessions",{data:{action:"revoke_all",extra:1},headers:{origin}})).status()).toBe(400);
 // No backend in this test environment: the BFF reports it honestly instead of claiming success.
 expect((await page.request.post("/api/account/sessions",{data:{action:"revoke_all"},headers:{origin}})).status()).toBe(503);
});
