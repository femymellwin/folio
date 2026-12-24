import type { SourceFilter } from './sources';

/** Only supported workspace scopes can reach the UI from a URL. */
export function sourceFromValue(value: unknown): SourceFilter {
  const first = Array.isArray(value) ? value[0] : value;
  return first === 'jira' || first === 'ado' || first === 'github' ? first : 'all';
}

export function sourceFromSearch(search: string): SourceFilter {
  return sourceFromValue(new URLSearchParams(search).get('source'));
}

export function sourceLink(source: SourceFilter, search = ''): string {
  const params = new URLSearchParams(search);
  params.set('source', sourceFromValue(source));
  return `?${params.toString()}`;
}

export const SOURCE_COOKIE="folio_source";
export function sourceFromPreference(search:string,cookie:string):SourceFilter {
  const params=new URLSearchParams(search);
  if(params.has("source"))return sourceFromValue(params.get("source"));
  const entry=cookie.split(";").map(part=>part.trim()).find(part=>part.startsWith(SOURCE_COOKIE+"="));
  return sourceFromValue(entry?.slice(SOURCE_COOKIE.length+1));
}
export function sourcePreferenceCookie(source:SourceFilter,secure=false) {
  return `${SOURCE_COOKIE}=${sourceFromValue(source)}; Path=/; Max-Age=31536000; SameSite=Lax${secure?"; Secure":""}`;
}
