import { githubConnections, githubOrg, githubToken, GitHubError, type GitHubKey } from "./github.ts";
/** A saved credential is selected by its org, never returned to the browser. */
export function githubConnectionToken(input:{token?:unknown;savedOrg?:unknown},existing?:GitHubKey|null):string {
  if(typeof input.token==="string"&&input.token.trim())return githubToken(input.token);
  if(typeof input.savedOrg==="string"&&existing){const org=githubOrg(input.savedOrg),connection=githubConnections(existing).find(key=>key.org===org);if(connection)return connection.token;}
  throw new GitHubError(400,"Enter a GitHub token or choose an existing saved connection.");
}
