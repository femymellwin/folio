# Folio workspace design

The current workspace combines three references in one interface:

- **AWS console:** clear heading hierarchy, structured white panels, strong text
  and practical tables.
- **Linear:** compact navigation, quiet surfaces, stable spacing and focused work
  lists.
- **Atlassian:** familiar list controls, explicit work states, source identity
  and issue detail drawers.

`src/app/workspace.css` is the current workspace design layer. The older
`overview.css`, `reference-theme.css` and `focus.css` remain as historical source
files but are no longer imported by the application layout. Shared component
geometry is still supplied by the existing component stylesheets; the workspace
layer defines the consistent surfaces, type scale and controls.

## Information hierarchy

The utility header holds the sole global source selector, search, notifications
and refresh. Appearance and read-only status sit in the sidebar utility area.
Provider navigation is grouped into collapsible sections; selecting a page opens
its section without changing the global source. My work begins with All personal
and retains Assigned, Reported, Watching, Completed and Saved collections.

Overview presents four compact, interactive metrics and a focus queue, with real
upcoming deadlines and source health in a context column. The work queue keeps
source, key, full title, relationship, status, reason, owner and update information
readable. The workload breakdown retains the distribution styles and textures.
Decorative page illustrations, oversized rounded heroes and emoji empty states
have been replaced by plain page headings and restrained stroke icons.

## Behavior preserved

Personal open work stays the default. Completed history and broader team work
remain on demand; existing source pinning, pagination, permission handling,
notifications and provider write guards are unchanged. All original provider
pages remain reachable. Detail drawers retain full source URLs and read-only
content.

The supplied HTML files remain design references, with their sample content
excluded from live data. All sixteen palettes, gradients, texture intensity and
three distribution styles remain in Appearance. Accents stay restrained while
source and status meanings remain stable.

The sidebar scrolls independently. Mobile navigation retains its focus trap,
Escape handling and scrim, and allows native dialogs such as Appearance to own
keyboard focus when open. Tables scroll inside their panels on narrow screens.
