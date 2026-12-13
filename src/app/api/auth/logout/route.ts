import {NextRequest,NextResponse} from "next/server";
import {CHALLENGE_COOKIE,SESSION_COOKIE,readWalletSession,validSameOrigin} from "@/lib/wallet-auth";
import {revokeSessions} from "@/lib/account-sessions";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 if(!validSameOrigin(request))return NextResponse.json({code:"ORIGIN_REJECTED"},{status:403,
  headers:{"cache-control":"no-store"}});
 // End this session server-side too (best effort; the cookie is cleared regardless).
 const session=readWalletSession(request.cookies.get(SESSION_COOKIE)?.value);
 if(session)await revokeSessions(session.address,{sessionId:session.sessionId});
 const response=NextResponse.json({authenticated:false},{headers:{"cache-control":"no-store"}});
 response.cookies.delete(SESSION_COOKIE);
 response.cookies.delete(CHALLENGE_COOKIE);
 return response;
}
