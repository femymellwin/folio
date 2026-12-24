'use client';
import {useEffect,useState} from 'react';
import {en} from '@/lib/i18n/en';
type Theme='system'|'light'|'dark';
export function ThemeControl({scope,live}:{scope:string;live:boolean}){
 const [theme,setTheme]=useState<Theme>('system');const [error,setError]=useState('');
 const key='folio:theme:'+scope;
 useEffect(()=>{let active=true;let local:Theme='system';try{const value=localStorage.getItem(key);if(value==='dark'||value==='light')local=value;}catch{} const frame=requestAnimationFrame(()=>{if(active)setTheme(local);});
 if(live)fetch('/api/preferences').then(response=>response.ok?response.json():null).then(body=>{if(active&&['system','light','dark'].includes(body?.theme))setTheme(body.theme);}).catch(()=>{});
 return()=>{active=false;cancelAnimationFrame(frame);};},[key,live]);
 useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
 async function change(value:Theme){setTheme(value);setError('');try{localStorage.setItem(key,value);}catch{}if(live){try{const response=await fetch('/api/preferences',{method:'PATCH',headers:{'Content-Type':'application/json','X-Folio-Action':'1'},body:JSON.stringify({theme:value})});if(!response.ok)throw new Error();}catch{setError('Appearance could not be saved to your account.');}}}
 return <label className="theme-control"><span className="sr-only">{en.theme.label}</span><select aria-label={en.theme.label} value={theme} onChange={event=>void change(event.target.value as Theme)}>{(['system','light','dark'] as const).map(value=><option key={value} value={value}>{en.theme[value]}</option>)}</select>{error&&<span role="status" className="theme-error">{error}</span>}</label>;
}
