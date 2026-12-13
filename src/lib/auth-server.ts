import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {SESSION_COOKIE,readWalletSession} from "@/lib/wallet-auth";
import {checkSession} from "@/lib/account-sessions";

/**
 * The signed-in wallet, or null. A valid cookie whose server-side session was
 * revoked (signed out everywhere) counts as signed out. If the backend can't
 * answer, the signed cookie alone is trusted until it expires (two hours).
 */
export async function currentWalletIdentity(){
 const jar=await cookies();
 const session=readWalletSession(jar.get(SESSION_COOKIE)?.value);
 if(!session)return null;
 return (await checkSession(session.address,session.sessionId))==="revoked"?null:session;
}
export async function requireWalletIdentity(){
 const current=await currentWalletIdentity();
 if(!current)redirect("/login");
 return current;
}
