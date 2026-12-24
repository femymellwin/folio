import { sourceLabel } from "@/lib/sources";
import { SourceIcon } from "./source-icon";
import type { WorkItem } from '@/lib/types';
export function SourceBadge({ item }: { item: Pick<WorkItem, 'source'> }) {
  return <span className={'source-badge source-' + (item.source ?? 'jira')}><SourceIcon source={item.source ?? "jira"} size={15} />{sourceLabel(item.source??'jira')}</span>;
}
