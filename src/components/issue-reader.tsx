"use client";
import { en } from "@/lib/i18n/en";
import { ageInDays, dueLabel, formatAgo } from "@/lib/insights";
import type { IssueDetail, WorkItem } from "@/lib/types";
import { isBlockedWork } from "@/lib/work-presentation";
export function IssueReader({
  item,
  detail,
  site,
  live,
  now,
  loading,
  error,
  onOpen,
}: {
  item: WorkItem;
  detail: IssueDetail | undefined;
  site: string;
  live: boolean;
  now: Date;
  loading: boolean;
  error: string | null;
  onOpen: (key: string) => void;
}) {
  const issue = detail ?? item;
  const description = detail?.description || item.description;
  const parentKey = issue.parentKey;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs tracking-[0.16em] text-copper-deep uppercase">
          {issue.projectName}{en.ui[" · "]}{issue.type}
        </p>
        {live ? (
          <a className="text-sm text-navy underline decoration-navy/20 underline-offset-4" href={`${site}/browse/${issue.key}`} target="_blank" rel="noreferrer">{en.ui["Open in Jira"]}</a>
        ) : (
          <span className="font-mono text-xs text-navy">{issue.key}</span>
        )}
      </div>
      <h3 className="mt-3 font-display text-3xl leading-tight tracking-tight sm:text-4xl">{issue.summary}</h3>
      {issue.status === "Loading" ? null : <div className="mt-4 flex flex-wrap gap-2">
        <span className={"status-badge status-"+(isBlockedWork(issue)?"blocked":issue.statusCategory)}>{issue.status}</span>
        <Chip tone={priorityTone(issue.priority)}>{issue.priority}</Chip>
        <Chip>{dueLabel(issue.due, now)}</Chip>
        {issue.resolution ? <Chip>{issue.resolution}</Chip> : null}
        {issue.inSprint ? <Chip>{en.ui["In sprint"]}</Chip> : null}
      </div>}

      {issue.status === "Loading" ? null : <div className="mt-6 grid gap-4 rounded-2xl bg-paper-2/80 px-4 py-4 text-sm sm:grid-cols-2">
        <Fact label={en.ui["Assignee"]} value={issue.assignee ?? "Unassigned"} />
        <Fact label={en.ui["Reporter"]} value={issue.reporter ?? "Unknown"} />
        <Fact label={en.ui["Created"]} value={when(issue.created, now)} />
        <Fact label={en.ui["Updated"]} value={when(issue.updated, now)} />
        {detail?.creator ? <Fact label={en.ui["Creator"]} value={detail.creator} /> : null}
        {detail?.watches != null ? <Fact label={en.ui["Watchers"]} value={String(detail.watches)} /> : null}
        {detail?.votes != null && detail.votes > 0 ? <Fact label={en.ui["Votes"]} value={String(detail.votes)} /> : null}
        {parentKey ? (
          <div>
            <div className="text-[11px] tracking-wide text-faint uppercase">{en.ui["Parent"]}</div>
            <button type="button" onClick={() => onOpen(parentKey)} className="mt-0.5 font-mono text-xs text-navy">
              {parentKey}
            </button>
          </div>
        ) : null}
      </div>}

      <TagRow label={en.ui["Labels"]} values={issue.labels} />
      <TagRow label={en.ui["Components"]} values={issue.components} />
      <TagRow label={en.ui["Versions"]} values={issue.versions} />

      <div className="mt-8">
        <h4 className="text-sm tracking-[0.16em] text-muted uppercase">{en.ui["Description"]}</h4>
        {loading && !description ? <p className="mt-3 text-sm text-muted">{en.ui["Opening the issue…"]}</p> : null}
        {description ? (
          <p className="mt-3 max-w-[68ch] text-[15.5px] leading-7 whitespace-pre-wrap text-ink">{description}</p>
        ) : loading ? null : (
          <p className="mt-3 text-sm text-muted">{en.ui["Jira has no description on this issue."]}</p>
        )}
      </div>

      {detail?.environment ? (
        <div className="mt-8">
          <h4 className="text-sm tracking-[0.16em] text-muted uppercase">{en.ui["Environment"]}</h4>
          <p className="mt-3 max-w-[68ch] text-sm leading-6 whitespace-pre-wrap text-muted">{detail.environment}</p>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-6 rounded-2xl bg-[#f6e4dc] px-4 py-3 text-sm text-copper-deep">
          {error}
        </p>
      ) : null}

      {detail && detail.subtasks.length > 0 ? (
        <div className="mt-8">
          <h4 className="text-sm tracking-[0.16em] text-muted uppercase">{en.ui["Subtasks"]}</h4>
          <ul className="mt-3 divide-y divide-line">
            {detail.subtasks.map((task) => (
              <li key={task.key} className="flex flex-wrap items-baseline justify-between gap-3 py-2">
                <button type="button" onClick={() => onOpen(task.key)} className="text-left text-sm">
                  <span className="font-mono text-xs text-navy">{task.key}</span>
                  <span className="ml-2">{task.summary}</span>
                </button>
                <span className="text-xs text-muted">{task.status}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {detail && detail.links.length > 0 ? (
        <div className="mt-8">
          <h4 className="text-sm tracking-[0.16em] text-muted uppercase">{en.ui["Linked work"]}</h4>
          <ul className="mt-3 divide-y divide-line">
            {detail.links.map((link) => (
              <li key={`${link.relation}-${link.key}`} className="py-2">
                <p className="text-xs text-muted">{link.relation}</p>
                <button type="button" onClick={() => onOpen(link.key)} className="mt-0.5 text-left text-sm">
                  <span className="font-mono text-xs text-navy">{link.key}</span>
                  {link.summary ? <span className="ml-2">{link.summary}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {detail && detail.attachments.length > 0 ? (
        <div className="mt-8">
          <h4 className="text-sm tracking-[0.16em] text-muted uppercase">{en.ui["Files"]}</h4>
          <ul className="mt-3 space-y-1 text-sm">
            {detail.attachments.map((file) => (
              <li key={file.id ?? file.name} className="flex justify-between gap-4">
                {live && file.id ? <a href={`/api/attachment/${encodeURIComponent(file.id)}?key=${encodeURIComponent(issue.key)}`} download className="text-pine underline underline-offset-4">{file.name}{en.ui[" ↓"]}</a> : <span>{file.name}</span>}
                <span className="text-xs text-muted">{fileSize(file.size)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-8">
        <h4 className="text-sm tracking-[0.16em] text-muted uppercase">{en.ui["Conversation"]}</h4>
        {loading && !detail ? <p className="mt-3 text-sm text-muted">{en.ui["Bringing the comments across…"]}</p> : null}
        {detail && detail.comments.length === 0 ? <p className="mt-3 text-sm text-muted">{en.ui["No comments yet."]}</p> : null}
        {detail && detail.commentTotal > detail.comments.length ? (
          <p className="mt-3 text-xs text-muted">{en.ui["Showing the latest "]}{detail.comments.length}{en.ui[" of "]}{detail.commentTotal}{en.ui["."]}</p>
        ) : null}
        <ol className="mt-2 space-y-5">
          {detail?.comments.map((comment) => (
            <li key={comment.id}>
              <p className="text-sm">
                {comment.author}
                <span className="ml-2 text-xs text-faint">{comment.created ? formatAgo(comment.created, now) : ""}</span>
              </p>
              {comment.body ? <p className="mt-1 max-w-[68ch] text-sm leading-6 whitespace-pre-wrap text-ink">{comment.body}</p> : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] tracking-wide text-faint uppercase">{label}</div>
      <div className="mt-0.5">{value}</div>
    </div>
  );
}

function Chip({ children, tone = "bg-paper text-ink" }: { children: string; tone?: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs ${tone}`}>{children}</span>;
}

function TagRow({ label, values }: { label: string; values: string[] }) {
  if (values.length === 0) return null;
  return (
    <div className="mt-4">
      <div className="text-[11px] tracking-wide text-faint uppercase">{label}</div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {values.map((value) => (
          <span key={value} className="rounded-full border border-line px-2.5 py-1 text-xs">
            {value}
          </span>
        ))}
      </div>
    </div>
  );
}

function priorityTone(priority: string) {
  if (/blocker|highest|critical|high|major/i.test(priority)) return "bg-[#f6e4dc] text-copper-deep";
  if (/low|minor|trivial|lowest/i.test(priority)) return "bg-paper text-muted";
  return "bg-paper text-ink";
}

function when(iso: string, now: Date) {
  const days = ageInDays(iso, now);
  if (days === 0) return "Today";
  return `${formatAgo(iso, now)} · ${days}d`;
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
