import {NextRequest,NextResponse} from "next/server";
import {currentWalletIdentity} from "@/lib/auth-server";
import {listSessions,revokeSessions} from "@/lib/account-sessions";
import {CHALLENGE_COOKIE,SESSION_COOKIE,validSameOrigin} from "@/lib/wallet-auth";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"cache-control":"private, no-store","x-content-type-options":"nosniff"};

/** This account's active sessions; `current` marks this browser. */
export async function GET(){
 const identity=await currentWalletIdentity();
 if(!identity)return NextResponse.json({code:"UNAUTHENTICATED"},{status:401,headers});
 const items=await listSessions(identity.address);
 if(!items)return NextResponse.json({code:"UNAVAILABLE"},{status:503,headers});
 return NextResponse.json({items:items.map(i=>({...i,current:i.session_id===identity.sessionId}))},{headers});
}

/** {"action":"revoke_all"} signs out every session, this one included. */
export async function POST(request:NextRequest){
 if(!validSameOrigin(request))return NextResponse.json({code:"ORIGIN_REJECTED"},{status:403,headers});
 const identity=await currentWalletIdentity();
 if(!identity)return NextResponse.json({code:"UNAUTHENTICATED"},{status:401,headers});
 let body:unknown=null;
 try{const text=await request.text();if(text.length<=128)body=JSON.parse(text);}catch{body=null;}
 if(!body||typeof body!=="object"||(body as {action?:unknown}).action!=="revoke_all"||Object.keys(body).length!==1)
  return NextResponse.json({code:"INVALID_INPUT"},{status:400,headers});
 const revoked=await revokeSessions(identity.address,"all");
 if(revoked===null)return NextResponse.json({code:"UNAVAILABLE"},{status:503,headers});
 const response=NextResponse.json({revoked},{headers});
 response.cookies.delete(SESSION_COOKIE);
 response.cookies.delete(CHALLENGE_COOKIE);
 return response;
}
