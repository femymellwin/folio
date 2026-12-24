import type { GitHubProject } from "./github";
export const githubProjectId=(project:Pick<GitHubProject,"org"|"number">)=>project.org.toLowerCase()+"/"+project.number;
export function orderedGitHubProjects(projects:GitHubProject[]) {
  return [...projects].sort((a,b)=>Number(a.closed)-Number(b.closed)||(b.itemCount??-1)-(a.itemCount??-1)||a.title.localeCompare(b.title)||a.org.localeCompare(b.org)||a.number-b.number);
}
export function selectedGitHubProject(projects:GitHubProject[],saved:string) {
  return projects.find(project=>githubProjectId(project)===saved)??orderedGitHubProjects(projects)[0]??null;
}
