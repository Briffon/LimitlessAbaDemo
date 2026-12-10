import React,{useState} from 'react';

import {placeSessions,minutes} from './calendar-layout';
import type {CalendarSession} from './calendar-layout';
export type CalendarDay={name:string;i:number;date:string};
function formatTime(value:string){const [h,m]=value.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM')}
function fmt(date:string,options:Intl.DateTimeFormatOptions){return new Intl.DateTimeFormat('en-US',{...options,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'))}
function tone(session:CalendarSession){if(session.status==='canceled')return 'is-canceled';if(!session.rbt||session.status==='coverage')return 'is-coverage';let sum=0;for(const c of session.client)sum+=c.charCodeAt(0);return 'tone-'+sum%4}
function SessionCard({session,onEdit,canEdit,style}:{session:CalendarSession;onEdit:(s:CalendarSession)=>void;canEdit:boolean;style?:React.CSSProperties}){
 const className='calendar-event '+tone(session);
 const content=<><span className="event-time">{formatTime(session.start)} – {formatTime(session.end)}</span><strong>{session.client}</strong><span className="event-person">{session.rbt||'Unassigned'} <span aria-hidden="true">·</span> {session.location}</span><span className="event-bcba">BCBA: {session.bcba}</span>{session.status!=='scheduled'&&<span className="event-status">{session.status==='coverage'?'Needs coverage':'Canceled'}</span>}</>;
 return canEdit?<button className={className} style={style} onClick={()=>onEdit(session)} aria-label={'Edit '+session.client+' session at '+formatTime(session.start)}>{content}</button>:<div className={className} style={style} aria-label={session.client+', '+formatTime(session.start)+' to '+formatTime(session.end)}>{content}</div>;
}
export function WeekCalendar({days,sessions,canEdit,onEdit,onAdd,today}:{days:CalendarDay[];sessions:CalendarSession[];canEdit:boolean;onEdit:(s:CalendarSession)=>void;onAdd:(date:string)=>void;today:string}){
 const startHour=Math.max(0,Math.min(8,...sessions.map(s=>Math.floor(minutes(s.start)/60))));
 const endHour=Math.min(24,Math.max(18,...sessions.map(s=>Math.ceil(minutes(s.end)/60))));
 const hourHeight=80,totalHeight=(endHour-startHour)*hourHeight;
 const [chosen,setChosen]=useState('');
 const selected=days.find(d=>d.date===chosen)||days.find(d=>d.date===today)||days[0];
 return <>
 <div className="calendar-scroll"><div className="calendar-grid" style={{'--days':days.length} as React.CSSProperties}>
  <div className="calendar-header"><div className="timezone-label">TIME</div>{days.map(day=><div className={'calendar-day-heading '+(day.date===today?'is-today':'')} key={day.date}><span>{day.name.slice(0,3)}</span><strong>{fmt(day.date,{day:'numeric'})}</strong><small>{fmt(day.date,{month:'short'})}</small>{canEdit&&<button onClick={()=>onAdd(day.date)} aria-label={'Add session on '+day.name}>+</button>}</div>)}</div>
  <div className="calendar-body" style={{height:totalHeight}}><div className="time-axis">{Array.from({length:endHour-startHour},(_,i)=><div className="time-label" key={i} style={{top:i*hourHeight}}>{formatTime(String(startHour+i).padStart(2,'0')+':00')}</div>)}</div>{days.map(day=><div className="calendar-column" key={day.date} style={{backgroundSize:'100% '+hourHeight+'px'}}>{placeSessions(sessions.filter(s=>s.date===day.date)).map(({session,lane,lanes})=><SessionCard key={session.id} session={session} onEdit={onEdit} canEdit={canEdit} style={{top:(minutes(session.start)-startHour*60)/60*hourHeight,height:Math.max(8,(minutes(session.end)-minutes(session.start))/60*hourHeight-2),left:'calc('+lane*100/lanes+'% + 4px)',width:'calc('+100/lanes+'% - 8px)'}}/>)}</div>)}</div>
 </div></div>
 <div className="mobile-calendar" aria-label="Daily calendar">
  <div className="mobile-day-strip" role="group" aria-label="Select a day">{days.map(day=><button key={day.date} className={selected?.date===day.date?'active':''} aria-pressed={selected?.date===day.date} onClick={()=>setChosen(day.date)}><span>{day.name.slice(0,3)}</span><strong>{fmt(day.date,{day:'numeric'})}</strong></button>)}</div>
  {selected&&<><div className="mobile-day-title"><div><strong>{selected.name}, {fmt(selected.date,{month:'short',day:'numeric'})}</strong><small>{sessions.filter(s=>s.date===selected.date).length} sessions</small></div>{canEdit&&<button onClick={()=>onAdd(selected.date)} aria-label={'Add session on '+selected.name}>＋</button>}</div>
  <div className="mobile-timeline" style={{height:totalHeight}}><div className="mobile-time-axis">{Array.from({length:endHour-startHour},(_,i)=><div className="time-label" key={i} style={{top:i*hourHeight}}>{formatTime(String(startHour+i).padStart(2,'0')+':00')}</div>)}</div><div className="mobile-day-column" style={{backgroundSize:'100% '+hourHeight+'px'}}>{placeSessions(sessions.filter(s=>s.date===selected.date)).map(({session,lane,lanes})=><SessionCard key={session.id} session={session} onEdit={onEdit} canEdit={canEdit} style={{top:(minutes(session.start)-startHour*60)/60*hourHeight,height:Math.max(8,(minutes(session.end)-minutes(session.start))/60*hourHeight-2),left:'calc('+lane*100/lanes+'% + 5px)',width:'calc('+100/lanes+'% - 10px)'}}/>)}</div></div></>}
 </div>
 </>;
}
