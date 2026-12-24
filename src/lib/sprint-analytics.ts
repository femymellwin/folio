import { AdoError, fetchItems, listIterations, type AdoTransport, type Iteration } from './ado.ts';
import { mapConcurrent } from './ado-discovery.ts';
import type { WorkItem } from './types';
export type WorkUpdate = { at: string; remaining?: number | null; iteration?: string; state?: string };
export type ItemUpdates = { key: string; updates: WorkUpdate[] };
export type SprintAnalytics = { days: { day: string; remaining: number | null }[]; covered: number; total: number; velocity: { name: string; completed: number | null; points: number | null; error?: string }[]; warnings: string[] };
const rec = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
export async function readWorkUpdates(get: AdoTransport, org: string, project: string, id: number): Promise<WorkUpdate[]> {
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/.test(org) || !Number.isSafeInteger(id) || id<1)throw new AdoError(400,'Invalid work item.');
  const updates: WorkUpdate[]=[];
  for(let skip=0;skip<20000;skip+=200){
    const raw=rec(await get(`https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/wit/workItems/${id}/updates?$top=200&$skip=${skip}&api-version=7.1`));
    if(!Array.isArray(raw.value))throw new AdoError(502,'Work item history did not return a page.');
    for(const entry of raw.value){const row=rec(entry),fields=rec(row.fields);const changed=rec(fields['System.ChangedDate']).newValue??row.revisedDate;const at=typeof changed==='string'?changed:'';if(!Number.isFinite(Date.parse(at)))continue;
      const update:WorkUpdate={at};const remaining=rec(fields['Microsoft.VSTS.Scheduling.RemainingWork']);
      if('newValue' in remaining)update.remaining=typeof remaining.newValue==='number'?remaining.newValue:null;
      const iteration=rec(fields['System.IterationPath']).newValue; if(typeof iteration==='string')update.iteration=iteration;
      const state=rec(fields['System.State']).newValue;if(typeof state==='string')update.state=state;
      updates.push(update);
    }
    if(raw.value.length<200)return updates.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  }
  throw new AdoError(502,'History page limit reached; chart is incomplete.');
}
/** End-of-day remaining hours for current members, using only observed estimate revisions. */
export function burndown(iteration: Iteration, histories: ItemUpdates[], now=new Date()) {
  if(!iteration.start||!iteration.finish)return [];
  const start=Date.parse(iteration.start.slice(0,10)),finish=Date.parse(iteration.finish.slice(0,10));
  if(!Number.isFinite(start)||!Number.isFinite(finish)||finish<start||finish-start>366*86400000)return [];
  const today=now.toISOString().slice(0,10);const days:{day:string;remaining:number|null}[]=[];
  for(let at=start;at<=finish;at+=86400000){const day=new Date(at).toISOString().slice(0,10);if(day>today){days.push({day,remaining:null});continue;}
    let remaining=0,measured=false;
    for(const history of histories){let value:number|null|undefined,scope='';for(const update of history.updates){if(Date.parse(update.at)>=at+86400000)break;if(update.remaining!==undefined)value=update.remaining;if(update.iteration!==undefined)scope=update.iteration;}
      if(scope!==iteration.path)continue;if(typeof value==='number'){remaining+=Math.max(0,value);measured=true;}
    }
    days.push({day,remaining:measured?Math.round(remaining*100)/100:null});
  }
  return days;
}
export {scrumPeople as standupPeople} from "./scrum-review.ts";
export async function sprintAnalytics(get:AdoTransport,org:string,tag:string,project:string,team:string,iterationId:string,items:WorkItem[]):Promise<SprintAnalytics>{
  const iterations=await listIterations(get,org,project,team);const iteration=iterations.find(row=>row.id===iterationId);if(!iteration)throw new AdoError(404,'Sprint not found.');
  const measured=items.filter(item=>/task/i.test(item.type));
  const results=await mapConcurrent(measured,4,async item=>({key:item.key,updates:await readWorkUpdates(get,org,project,item.ado!.id)}));
  const histories=results.flatMap(row=>row.status==='fulfilled'?[row.value]:[]);
  const past=iterations.filter(row=>row.finish && row.finish.slice(0,10)<new Date().toISOString().slice(0,10) && (!iteration.finish || row.finish<=iteration.finish)).slice(-5);
  const velocities=await mapConcurrent(past,4,async sprint=>{
    const asOf=sprint.finish!.slice(0,10)+'T23:59:59.999Z';const query=`SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.IterationPath] = '${sprint.path.replace(/'/g,"''")}' ASOF '${asOf}'`;
    const raw=rec(await get(`https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/wit/wiql?$top=20000&api-version=7.1`,{method:'POST',body:{query}}));
    if(!Array.isArray(raw.workItems)||raw.workItems.length>=20000)throw new AdoError(502,'Sprint snapshot is incomplete.');
    const ids=raw.workItems.map(value=>Number(rec(value).id));const snapshot=await fetchItems(get,org,tag,ids,asOf);
    if(snapshot.length!==ids.length)throw new AdoError(502,'Some historical items are inaccessible.');
    const backlog=snapshot.filter(item=>!/task|epic|feature|initiative/i.test(item.type));const done=backlog.filter(item=>item.statusCategory==='done');
    return {name:sprint.name,completed:done.length,points:done.some(item=>item.storyPoints!=null)?done.reduce((sum,item)=>sum+(item.storyPoints??0),0):null};
  });
  return {days:burndown(iteration,histories),covered:histories.length,total:measured.length,velocity:velocities.map((row,index)=>row.status==='fulfilled'?row.value:{name:past[index].name,completed:null,points:null,error:'Historical snapshot unavailable'}),warnings:[...(histories.length<measured.length?['Some task histories are inaccessible. Remaining hours are partial.']:[]),'Burndown follows tasks currently in this sprint; tasks moved out are excluded. Values use UTC day boundaries.',...(measured.some(item=>item.remainingSeconds==null)?['Some tasks have no remaining-work estimate.']:[])]};
}
