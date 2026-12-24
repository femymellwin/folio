const paths = {
  info:"M12 11v6M12 7h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  folder:"M3 7h7l2-3h9v16H3z",
  settings:"M4 7h16M4 17h16M8 4v6M16 14v6",
  expand:"M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6",
  chart:"M3 3v18h18M7 16l4-5 4 2 5-7",
  filter:"M3 4h18l-7 8v7l-4 2v-9L3 4Z",
  hourglass:"M6 3h12M6 21h12M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4M9 6h6M9 18h6",
  layers:"m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  board:"M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z",
  list:"M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  calendar:"M4 5h16v16H4zM8 3v4M16 3v4M4 10h16",
  check:"m5 12 4 4L19 6",
  arrow:"M5 12h14m-5-5 5 5-5 5",
  external:"M14 3h7v7M21 3l-11 11M9 5H3v16h16v-6",
  people:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 4a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.9M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  flag:"M5 21V3m0 1c5-3 9 3 14 0v10c-5 3-9-3-14 0",
  clock:"M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  search:"M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  refresh:"M20 7a9 9 0 0 0-15-2L2 8M2 2v6h6M4 17a9 9 0 0 0 15 2l3-3m0 6v-6h-6",
} as const;
export function UiIcon({name,size=18}:{name:keyof typeof paths;size?:number}) {
  return <svg className="ui-symbol" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}
