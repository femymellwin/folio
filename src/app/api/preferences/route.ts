import { cookies } from 'next/headers';
import { accountPreferences, findSession } from '@/lib/accounts';
import { allowedMutation } from '@/lib/service-security';
import { SESSION_COOKIE } from '@/lib/session';
import {parseWorkspaceSources} from '@/lib/workspace-sources';
import {parseWorkspaceProfile} from '@/lib/workspace-profile';
async function person(){const visitor=await findSession((await cookies()).get(SESSION_COOKIE)?.value??'');return visitor?.kind==='account'?visitor.account:null;}
export async function GET(){const account=await person();return Response.json(account?await accountPreferences(account.id):{theme:'system',profile:null,workspaceSources:null},{headers:{'Cache-Control':'no-store'}});}
export async function PATCH(request:Request){
  if(!allowedMutation(request))return Response.json({error:'Submit from Folio.'},{status:403});
  const account=await person();if(!account)return Response.json({error:'Sign in again.'},{status:401});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=='object'||!('theme' in body||'profile' in body||'workspaceSources' in body))return Response.json({error:'Choose a theme, profile or workspace sources.'},{status:400});
  if('theme' in body&&!['system','light','dark'].includes(body.theme))return Response.json({error:'Choose a valid theme.'},{status:400});
  try{
    const profile='profile' in body?parseWorkspaceProfile(body.profile):undefined;
    return Response.json(await accountPreferences(account.id,body.theme,profile,'workspaceSources' in body?parseWorkspaceSources(body.workspaceSources):undefined),{headers:{'Cache-Control':'no-store'}});
  }catch(error){return Response.json({error:error instanceof Error?error.message:'Could not save your preferences.'},{status:400});}
}
