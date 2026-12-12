import React from 'react';
import type {CalendarSession} from './calendar-layout';
export type CalendarDay={name:string;i:number;date:string};
function formatTime(value:string){const [h,m]=value.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM')}
function fmt(date:string,options:Intl.DateTimeFormatOptions){return new Intl.DateTimeFormat('en-US',{...options,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'))}
function tone(session:CalendarSession){if(session.status==='canceled')return 'is-canceled';if(!session.rbt||session.status==='coverage')return 'is-coverage';let sum=0;for(const c of session.client)sum+=c.charCodeAt(0);return 'tone-'+sum%4}
function SessionCard({session,onEdit,canEdit}:{session:CalendarSession;onEdit:(s:CalendarSession)=>void;canEdit:boolean}){
 const content=<><span className="event-time">{formatTime(session.start)} – {formatTime(session.end)}</span><strong>{session.rbt||'Unassigned'}</strong><span className="event-person">{session.location}</span>{!session.bcba&&<span className="event-status">BCBA unassigned</span>}{session.status!=='scheduled'&&<span className="event-status">{session.status==='coverage'?'Needs coverage':'Canceled'}</span>}</>;
 const className='calendar-event client-session '+tone(session);
 return canEdit?<button className={className} onClick={()=>onEdit(session)} aria-label={'Edit '+session.client+' session at '+formatTime(session.start)}>{content}</button>:<div className={className} aria-label={session.client+', '+formatTime(session.start)+' to '+formatTime(session.end)}>{content}</div>;
}
export function WeekCalendar({days,sessions,canEdit,onEdit,onAdd,today,view}:{days:CalendarDay[];sessions:CalendarSession[];canEdit:boolean;onEdit:(s:CalendarSession)=>void;onAdd:(date:string,client?:string)=>void;today:string;view:'day'|'week'}){
 const clients=[...new Set(sessions.map(s=>s.client))].sort((a,b)=>a.localeCompare(b));
 return <div className={'client-schedule view-'+view}>
  {view==='week'&&<p className="swipe-hint">Swipe across to see the rest of the week</p>}
  <div className="client-grid-scroll"><table className="client-grid">
   <thead><tr><th scope="col" className="client-header">CLIENT / BCBA</th>{days.map(day=><th scope="col" key={day.date} className={'client-day-heading '+(day.date===today?'is-today':'')}><span>{day.name}</span><strong>{fmt(day.date,{month:'short',day:'numeric'})}</strong></th>)}</tr></thead>
   <tbody>{clients.map(client=>{const bcbas=[...new Set(sessions.filter(s=>s.client===client).map(s=>s.bcba||'BCBA unassigned'))].sort();return <tr key={client}><th scope="row" className="client-name"><strong>{client}</strong><small>{bcbas.join(', ')}</small></th>{days.map(day=>{const items=sessions.filter(s=>s.client===client&&s.date===day.date).sort((a,b)=>a.start.localeCompare(b.start)||a.id-b.id);return <td key={day.date} className="client-day-cell"><div className="client-day-items">{items.map(s=><SessionCard key={s.id} session={s} onEdit={onEdit} canEdit={canEdit}/>)}{canEdit&&<button className="add-client-session" aria-label={'Add session for '+client+' on '+day.name} onClick={()=>onAdd(day.date,client)}>＋</button>}{!canEdit&&items.length===0&&<span className="no-session">—</span>}</div></td>})}</tr>})}</tbody>
  </table></div>
 </div>;
}
