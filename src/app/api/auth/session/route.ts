import {NextResponse} from "next/server";
import {currentWalletIdentity} from "@/lib/auth-server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(){
 const session=await currentWalletIdentity();
 return NextResponse.json(session?{authenticated:true,address:session.address,expires_at_unix:session.expires}:
  {authenticated:false},{headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
}
