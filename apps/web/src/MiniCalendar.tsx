import React,{useEffect,useState} from 'react';
function addDays(s:string,n:number){const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export function MiniCalendar({week,onSelect,today}:{week:string;onSelect:(date:string)=>void;today:string}){
 const [month,setMonth]=useState(week.slice(0,7));
 useEffect(()=>setMonth(week.slice(0,7)),[week]);
 const first=month+'-01', d=new Date(first+'T00:00:00Z'),offset=(d.getUTCDay()+6)%7,start=addDays(first,-offset);
 const title=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(d);
 function shift(n:number){const dt=new Date(first+'T00:00:00Z');dt.setUTCMonth(dt.getUTCMonth()+n);setMonth(dt.toISOString().slice(0,7))}
 return <div className="mini-calendar"><div className="mini-head"><strong>{title}</strong><div><button aria-label="Previous month" onClick={()=>shift(-1)}>‹</button><button aria-label="Next month" onClick={()=>shift(1)}>›</button></div></div><div className="mini-grid">{['M','T','W','T','F','S','S'].map((x,i)=><span className="mini-weekday" key={i}>{x}</span>)}{Array.from({length:42},(_,i)=>{const date=addDays(start,i);return <button key={date} className={(date.slice(0,7)!==month?'outside ':'')+(date>=week&&date<=addDays(week,5)?'in-week ':'')+(date===today?'today-date':'')} aria-label={'Show week of '+date} onClick={()=>onSelect(date)}>{Number(date.slice(-2))}</button>})}</div></div>;
}
