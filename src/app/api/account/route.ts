import { SyncStore, syncScope } from "@/lib/sync-store";
import { cookies } from 'next/headers';
import { AccountError, deleteAccount, findSession } from '@/lib/accounts';
import { eraseSyncedAccount } from '@/lib/account-data';
import { auditConnection, guardMutation } from '@/lib/service-security';
import { SESSION_COOKIE } from '@/lib/session';
export async function DELETE(request: Request) {
  const rejected=guardMutation(request,'delete-account');if(rejected)return rejected;
  const jar=await cookies();const visitor=await findSession(jar.get(SESSION_COOKIE)?.value??'');
  if(visitor?.kind!=='account')return Response.json({error:'Sign in again.'},{status:401});
  const body=await request.json().catch(()=>null);
  if(typeof body?.password!=='string')return Response.json({error:'Enter your password.'},{status:400});
  try {
    await deleteAccount(visitor.account.id,body.password,()=>eraseSyncedAccount(visitor.account.id, new SyncStore(), visitor.jira ? [syncScope(visitor.account.id, { mode: "live", ...visitor.jira })] : []));
    auditConnection(visitor.account.id,'account','delete');jar.delete(SESSION_COOKIE);
    return Response.json({ok:true});
  } catch(error) {return Response.json({error:error instanceof AccountError?error.message:'A sync step may still be finishing. Pause sync and retry deletion.'},{status:409});}
}
