import type { WorkspaceView } from "./workspace-model";
import type { SourceFilter } from "./sources";
export type AppView = "overview" | "work" | "saved" | "sync" | "ado-sprint" | "ado-tree" | "connections" | "github-projects" | "github-issues" | WorkspaceView;
export const NAVIGATION: { id: AppView; label: string; group: string; path: string; needs?: "jira" | "ado" | "github" | "account" }[] = [
  { id: "overview", label: "Overview", group: "Personal", path: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z" },
  { id: "work", label: "My work", group: "Personal", path: "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01" },
  { id: "saved", label: "Saved issues", group: "Personal", path: "M6 3h12v18l-6-4-6 4z" },
  { id: "ado-sprint", label: "Sprint & board", group: "Azure DevOps", needs: "ado", path: "M3 4h5v16H3z M10 4h5v10h-5z M17 4h4v13h-4z" },
  { id: "ado-tree", label: "Backlog tree", group: "Azure DevOps", needs: "ado", path: "M12 3v7 M5 21v-7h14v7 M5 17h.01 M19 17h.01" },
  { id: "projects", label: "Projects", group: "Jira delivery", needs: "jira", path: "M3 7h7l2-3h9v16H3z" },
  { id: "boards", label: "Boards & sprints", group: "Jira delivery", needs: "jira", path: "M3 4h5v16H3z M10 4h5v10h-5z M17 4h4v13h-4z" },
  { id: "epics", label: "Epics & hierarchy", group: "Jira delivery", needs: "jira", path: "M12 3v7 M5 21v-7h14v7 M5 17h.01 M19 17h.01" },
  { id: "activity", label: "Activity", group: "Jira insights", needs: "jira", path: "M3 12h4l3-8 4 16 3-8h4" },
  { id: "time", label: "Time tracking", group: "Jira insights", needs: "jira", path: "M12 8v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0" },
  { id: "reports", label: "Reports", group: "Jira insights", needs: "jira", path: "M4 20V10 M12 20V4 M20 20v-7" },
  { id: "sync", label: "Sync & history", group: "Jira insights", needs: "jira", path: "M20 7a9 9 0 0 0-15-2L2 8 M2 2v6h6 M4 17a9 9 0 0 0 15 2l3-3 M22 22v-6h-6" },
  { id: "search", label: "Advanced search", group: "Jira insights", needs: "jira", path: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0" },
  { id:"github-projects",label:"Projects & boards",group:"GitHub Enterprise",needs:"github",path:"M3 5h18v15H3z M8 3v4 M16 3v4 M9 10v7 M15 10v4" },
  { id:"github-issues",label:"Issues & pull requests",group:"GitHub Enterprise",needs:"github",path:"M12 8v4m0 4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0" },
  { id: "connections", label: "Connections", group: "Settings", needs: "account", path: "M9 7V3 M15 7V3 M6 7h12v4a6 6 0 0 1-12 0z M12 17v4" },
];

export function visibleNavigation(sources: { jira: boolean; ado: boolean; github?:boolean; account: boolean }, source:SourceFilter="all") {
  return NAVIGATION.filter(item=>!item.needs||(sources[item.needs]&&(item.needs==="account"||source==="all"||item.needs===source)));
}

/** Navigation cannot change the explicit source preference. */
export function viewForSource(view:AppView,source:SourceFilter):AppView {
  const needs=NAVIGATION.find(item=>item.id===view)?.needs;
  return needs&&needs!=="account"&&source!=="all"&&needs!==source?"overview":view;
}
