'use client';
import {useEffect,useRef,useState} from 'react';
export function AnimatedNumber({value}:{value:number}){
 const [shown,setShown]=useState(value);const previous=useRef(0);
 useEffect(()=>{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;let frame=0;let start:number|null=null;const from=previous.current;function tick(now:number){if(start===null)start=now;const progress=Math.min(1,(now-start)/650);setShown(Math.round(from+(value-from)*(1-Math.pow(1-progress,3))));if(progress<1)frame=requestAnimationFrame(tick);else previous.current=value;}frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);},[value]);
 return <span aria-label={String(value)}><span aria-hidden="true">{shown}</span></span>;
}
export function Sparkline({values,label}:{values:number[];label:string}){
 const max=Math.max(1,...values);const points=values.map((value,index)=>`${index/Math.max(1,values.length-1)*120},${27-value/max*24}`).join(' ');
 return <svg className="metric-sparkline" viewBox="0 0 120 30" role="img" aria-label={label}><title>{label}</title><polyline points={points}/></svg>;
}
