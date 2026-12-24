export const WORKSPACE_ROLES=["contributor","scrum-master","product-owner","engineering-manager"] as const;
export type WorkspaceRole=typeof WORKSPACE_ROLES[number];
export type DashboardContext=
  |{source:"jira";kind:"board"|"sprint";id:string;name:string}
  |{source:"github";org:string;number:number;name:string}
  |{source:"ado";org:string;project:string;team:string;iteration:string;name:string};
export type WorkspaceProfile={role:WorkspaceRole;wipLimit:number;context:DashboardContext|null};
export const ROLE_DETAILS:Record<WorkspaceRole,{label:string;title:string;description:string;focus:string}>= {
  contributor:{label:"Contributor",title:"Your focus today",description:"Your next actions, across your connected tools.",focus:"Personal priorities, deadlines and the work you own."},
  "scrum-master":{label:"Scrum Master",title:"Keep delivery moving",description:"Find blockers, aging work and pressure on your team's flow.",focus:"Blockers, work in progress, quiet items and sprint delivery."},
  "product-owner":{label:"Product Owner",title:"Shape what comes next",description:"Review priorities, ownership and the readiness of your backlog.",focus:"High priorities, unowned work and backlog readiness."},
  "engineering-manager":{label:"Engineering Manager",title:"See delivery risks early",description:"Watch delivery risks, team ownership and approaching commitments.",focus:"Delivery risks, deadlines, aging work and ownership."},
};
export const defaultWorkspaceProfile=():WorkspaceProfile=>({role:"contributor",wipLimit:5,context:null});
const field=(value:unknown,max=160):value is string=>typeof value==="string"&&value.length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
/** Preferences are untrusted input; context can only describe an existing read API. */
export function parseWorkspaceProfile(value:unknown):WorkspaceProfile|null{
  if(value===null)return null;
  if(!value||typeof value!=="object")throw new Error("Choose a valid workspace profile.");
  const row=value as Record<string,unknown>;
  if(!WORKSPACE_ROLES.includes(row.role as WorkspaceRole)||!Number.isInteger(row.wipLimit)||Number(row.wipLimit)<1||Number(row.wipLimit)>100)throw new Error("Choose a role and a work-in-progress threshold from 1 to 100.");
  let context:DashboardContext|null=null;
  if(row.context!=null){
    if(typeof row.context!=="object")throw new Error("Choose a valid dashboard scope.");
    const c=row.context as Record<string,unknown>;
    if(!field(c.name,240))throw new Error("Choose a named board or sprint.");
    if(c.source==="jira"&&(c.kind==="board"||c.kind==="sprint")&&typeof c.id==="string"&&/^\d{1,12}$/.test(c.id))context={source:c.source,kind:c.kind,id:c.id,name:c.name};
    else if(c.source==="github"&&field(c.org)&&/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(c.org)&&Number.isSafeInteger(c.number)&&Number(c.number)>0)context={source:c.source,org:c.org,number:Number(c.number),name:c.name};
    else if(c.source==="ado"&&field(c.org)&&field(c.project)&&field(c.team)&&field(c.iteration))context={source:c.source,org:c.org,project:c.project,team:c.team,iteration:c.iteration,name:c.name};
    else throw new Error("Choose a valid board or sprint from your connected source.");
  }
  return {role:row.role as WorkspaceRole,wipLimit:Number(row.wipLimit),context};
}
