"use client";

/** Decorative geometry adapted from the supplied design references. */
export function PetalArt() {
  return <svg className="page-heading-art" viewBox="0 0 280 160" fill="none" aria-hidden="true" focusable="false">
    <g transform="translate(185 80)">{Array.from({length:12},(_,index)=><ellipse key={index} cx="0" cy="-37" rx="15" ry={35+(index%3)*4} fill={`var(--signature-${index%5+1})`} opacity=".2" transform={`rotate(${index*30})`}/>)}<circle r="22" fill="white" opacity=".84"/><circle r="10" fill="var(--signature-1)" opacity=".14"/></g>
    <circle cx="63" cy="35" r="3.5" fill="var(--decor-mint-line)"/>
    <circle cx="79" cy="125" r="2.5" fill="var(--action)" opacity=".3"/>
    <path d="M246 24v9m-4.5-4.5h9M109 67v7m-3.5-3.5h7" stroke="var(--decor-iris-line)" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>;
}

export function MetricBloom() {
  return <svg className="metric-bloom" viewBox="0 0 116 116" aria-hidden="true" focusable="false">
    <g transform="translate(58 58)" fill="var(--metric-petal)">
      {Array.from({length:8},(_,index)=><path key={index} d="M0-7C-7-15-14-33 0-46C14-33 7-15 0-7Z" transform={`rotate(${index*45})`}/>)}
      <circle r="4"/>
    </g>
  </svg>;
}
