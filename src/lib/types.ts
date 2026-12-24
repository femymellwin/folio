export type StatusCategory = "new" | "indeterminate" | "done" | "undefined";

export type SourceId = "jira" | "ado" | "github";

export type WorkItem = {
  id: string;
  key: string;
  summary: string;
  status: string;
  statusCategory: StatusCategory;
  priority: string;
  type: string;
  projectKey: string;
  projectName: string;
  assignee: string | null;
  /** Individual GitHub assignees; display names containing commas are never split. */
  assignees?: string[];
  reporter: string | null;
  labels: string[];
  created: string;
  updated: string;
  due: string | null;
  resolved: string | null;
  inSprint: boolean;
  parentKey: string | null;
  description: string;
  descriptionComplete?: boolean;
  components: string[];
  versions: string[];
  resolution: string | null;
  estimateSeconds?: number | null;
  remainingSeconds?: number | null;
  spentSeconds?: number | null;
  storyPoints?: number | null;
  statusId?: string;
  /** Where the item came from. Missing means Jira. */
  source?: SourceId;
  github?: { owner:string; repo:string; number:number; kind:"issue"|"pull"|"draft"; projectNumber?:number; itemId?:string; fields?:Record<string,string> };
  /** Azure DevOps reference, used to open history and the web page. */
  ado?: { org: string; project: string; id: number; url: string; iteration: string; area: string };
};

export type IssueComment = {
  id: string;
  author: string;
  created: string;
  body: string;
};

export type IssueLink = {
  relation: string;
  key: string;
  summary: string;
  status: string;
};

export type IssueFile = {
  id?: string;
  created?: string;
  author?: string;
  name: string;
  size: number;
  mime: string;
};

export type IssueDetail = WorkItem & {
  creator: string | null;
  environment: string;
  watches: number | null;
  votes: number | null;
  commentTotal: number;
  comments: IssueComment[];
  links: IssueLink[];
  subtasks: { key: string; summary: string; status: string }[];
  attachments: IssueFile[];
};

export type SourceStatus = {
  source: SourceId; name: string; count: number; fetchedAt: string | null;
  health: "healthy" | "empty" | "error" | "stale"; firstProject?: string;
  message?: string; errorKind?: "auth" | "permission" | "certificate" | "network" | "rate-limit" | "server" | "unknown";
};
export type DashboardData = {
  mode: "live" | "sample";
  site: string;
  email: string;
  fetchedAt: string;
  user: {
    displayName: string;
    accountId: string | null;
  };
  issues: WorkItem[];
  waiting: WorkItem[];
  watching: WorkItem[];
  shipped: WorkItem[];
  library: WorkItem[];
  libraryTotal: number;
  /** Which systems are connected. Missing means Jira only (older payloads and the sample). */
  sources?: { configured?:SourceId[];connected?:SourceId[];jira: boolean; ado: boolean; github?:boolean; githubOrg?:string; githubOrgs?:string[]; githubUser?:string; githubError?:string; adoOrgs: string[]; adoChecks?: { org: string; state: "reachable" | "denied" | "empty" | "unavailable"; projectCount: number; firstProject?: string }[]; adoError?: string; jiraError?: string; status?: SourceStatus[] };
};

export type LiveSession = {
  mode: "live";
  site: string;
  email: string;
  token: string;
};

export type Session = LiveSession | { mode: "sample" };
