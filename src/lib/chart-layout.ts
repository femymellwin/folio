export type ChartSegment = {name:string;value:number;color:string};
export function validSegments(segments:ChartSegment[]) {return segments.filter(segment=>Number.isFinite(segment.value)&&segment.value>0);}
/** Slice the remaining rectangle so every tile's area retains its true share. */
export function treemapTiles(segments:ChartSegment[],width=320,height=180) {
  const values=validSegments(segments).map((segment,index)=>({...segment,index})).sort((a,b)=>b.value-a.value||a.index-b.index);
  let remaining=values.reduce((sum,segment)=>sum+segment.value,0),x=0,y=0,w=width,h=height;
  if(!Number.isFinite(remaining)||remaining<=0||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return [];
  const total=remaining;
  return values.map(segment=>{
    const share=segment.value/remaining;
    const tile={...segment,x,y,width:w>=h?w*share:w,height:w>=h?h:h*share,share:segment.value/total};
    if(w>=h){x+=tile.width;w=Math.max(0,w-tile.width);}else{y+=tile.height;h=Math.max(0,h-tile.height);}
    remaining-=segment.value;
    return tile;
  });
}
/** Parallel chevron boundaries preserve area: each band's area is width × height. */
export function ribbonBands(segments:ChartSegment[]) {
  const values=validSegments(segments),total=values.reduce((sum,segment)=>sum+segment.value,0);
  if(!total||!Number.isFinite(total))return [];
  let offset=0;
  return values.map(segment=>{
    const width=segment.value/total*320,x=offset;offset+=width;
    const points=[[x,25],[x+width,25],[x+width+10,50.5],[x+width,76],[x,76],[x+10,50.5]];
    return {...segment,x,width,share:segment.value/total,points,path:points.map(([px,py],index)=>`${index?"L":"M"}${px} ${py}`).join("")+"Z"};
  });
}
