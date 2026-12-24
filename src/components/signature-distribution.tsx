"use client";
import { useId } from "react";
import { DISTRIBUTION_STYLES } from "@/lib/appearance";
import { treemapTiles,ribbonBands,validSegments,type ChartSegment } from "@/lib/chart-layout";
import type { Appearance } from "@/lib/appearance";
import { useAppearance } from "./appearance-provider";
import { SignaturePatternDefs } from "./signature-patterns";
import { Donut } from "./visuals";

export function DistributionStylePicker(){
  const {appearance,save}=useAppearance();
  return <label className="distribution-style-picker"><span>View</span><select value={appearance.distribution} onChange={event=>save({...appearance,distribution:event.target.value as typeof appearance.distribution})}>{Object.entries(DISTRIBUTION_STYLES).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>;
}
export function SignatureDistribution({segments,variant}:{segments:ChartSegment[];variant?:Appearance["distribution"]}){
  const {appearance}=useAppearance();const id="distribution-"+useId().replace(/:/g,"");
  const selected=variant??appearance.distribution;
  const values=validSegments(segments),total=values.reduce((sum,segment)=>sum+segment.value,0);
  if(!total || !Number.isFinite(total))return <p className="chart-empty">No open work to display.</p>;
  if(selected==="silk")return <Donut segments={values} size={164} label={total} sublabel="open items"/>;
  const label=values.map(segment=>`${segment.name}: ${segment.value}`).join(", ");
  return <div className={"signature-chart signature-chart-"+selected}><svg viewBox={selected==="crystal"?"0 0 320 180":"0 0 330 102"} role="img" aria-label={label}>
    <SignaturePatternDefs id={id}/>
    {selected==="crystal"?treemapTiles(values).map(tile=><g key={tile.name}><title>{`${tile.name}: ${tile.value} (${(tile.share*100).toFixed(1)}%)`}</title><rect x={tile.x} y={tile.y} width={tile.width} height={tile.height} rx="6" fill={tile.color} stroke="white" strokeWidth="3"/><rect x={tile.x+1.5} y={tile.y+1.5} width={Math.max(0,tile.width-3)} height={Math.max(0,tile.height-3)} rx="5" fill={`url(#${id})`}/></g>):ribbonBands(values).map(segment=><g key={segment.name}><title>{`${segment.name}: ${segment.value} (${(segment.share*100).toFixed(1)}%)`}</title><path d={segment.path} fill={segment.color}/><path d={segment.path} fill={`url(#${id})`}/>{segment.x>0&&<path d={`M${segment.x} 25l10 25.5-10 25.5`} stroke="white" strokeWidth="2" fill="none"/>}</g>)}
  </svg><p>{total} open items · {DISTRIBUTION_STYLES[selected]}</p></div>;
}
