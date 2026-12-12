import React,{useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import {WeekCalendar} from './WeekCalendar';
import {MiniCalendar} from './MiniCalendar';

type User={username:string;name:string;role:'admin'|'employee';discipline?:'RBT'|'BCBA'};
type DemoExample={username:string;name:string;slots:number};
type Status='scheduled'|'coverage'|'canceled';
type Session={id:number;date:string;start:string;end:string;rbt:string|null;bcba:string;client:string;location:string;status:Status;templateId:number|null; recurrence?:string};
type Master={id:number;weekday:number;start:string;end:string;rbt:string|null;bcba:string;client:string;location:string;recurrence:string};
type Draft=Omit<Session,'id'|'templateId'|'recurrence'>;
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const initial:Draft={date:'',start:'09:00',end:'12:00',rbt:'Maya Chen',bcba:'Dr. Elena Rivera',client:'Oliver W.',location:'North Clinic',status:'scheduled'};
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
function addDays(s:string,n:number){const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function monday(s:string){const day=new Date(s+'T00:00:00Z').getUTCDay();return addDays(s,-((day+6)%7))}
function fmt(s:string,options:Intl.DateTimeFormatOptions){return new Intl.DateTimeFormat('en-US',{...options,timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'))}
function time(s:string){const [h,m]=s.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?'a':'p')}
function hours(s:Session){const n=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3));return (n(s.end)-n(s.start))/60}
function unique(values:(string|null)[]){return [...new Set(values.filter((x):x is string=>!!x))].sort()}
const emptyFilters={rbt:'',bcba:'',client:'',location:'',day:'',assignment:''};
async function api(url:string,options?:RequestInit){let res:Response;try{res=await fetch(url,options)}catch{throw Error('Cannot reach the scheduling service. Reload the preview or open it in the Windows browser.')}if(!res.ok){let msg='The scheduling service returned HTTP '+res.status+'.';try{msg=(await res.json()).error||msg}catch{}throw Error(msg)}return res.status===204?null:res.json()}

function App(){
 const dialogRef=useRef<HTMLDivElement>(null);
 const [accounts,setAccounts]=useState<User[]>([]),[accountError,setAccountError]=useState(false);
 const [examples,setExamples]=useState<DemoExample[]>([]);
 const [user,setUser]=useState<User|null>(null),[checking,setChecking]=useState(true),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[loginError,setLoginError]=useState(''),[showPassword,setShowPassword]=useState(false);
 const [week,setWeek]=useState(()=>monday(localDate())),[sessions,setSessions]=useState<Session[]>([]),[master,setMaster]=useState<Master[]>([]);
 const [drawerOpen,setDrawerOpen]=useState(false);
 const [view,setView]=useState<'day'|'week'>('day');
 const [focusDate,setFocusDate]=useState(localDate);
 const drawerRef=useRef<HTMLDivElement>(null);
 const selectDate=(date:string)=>{setFocusDate(date);setWeek(monday(date))};
 const [filters,setFilters]=useState(emptyFilters),[dark,setDark]=useState(()=>localStorage.getItem('limitless-theme')!=='light');
 const [draft,setDraft]=useState<Draft|null>(null),[editing,setEditing]=useState<number|null>(null),[error,setError]=useState(''),[formError,setFormError]=useState(''),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false);
 useEffect(()=>{
  if(!draft)return;
  const previous=document.activeElement as HTMLElement|null;
  const dialog=dialogRef.current;
  dialog?.querySelector<HTMLInputElement>('input')?.focus();
  function onKey(e:KeyboardEvent){
   if(e.key==='Escape'){e.preventDefault();setDraft(null);return}
   if(e.key!=='Tab'||!dialog)return;
   const controls=Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)'));
   if(!controls.length)return;
   if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls[controls.length-1].focus()}
   else if(!e.shiftKey&&document.activeElement===controls[controls.length-1]){e.preventDefault();controls[0].focus()}
  }
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus()};
 },[!!draft]);
 useEffect(()=>{
  if(!drawerOpen)return;
  const previous=document.activeElement as HTMLElement|null;
  const panel=drawerRef.current;
  panel?.querySelector<HTMLButtonElement>('button')?.focus();
  function onKey(e:KeyboardEvent){
   if(e.key==='Escape'){e.preventDefault();setDrawerOpen(false);return}
   if(e.key!=='Tab'||!panel)return;
   const controls=Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)'));
   if(!controls.length)return;
   if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls[controls.length-1].focus()}
   else if(!e.shiftKey&&document.activeElement===controls[controls.length-1]){e.preventDefault();controls[0].focus()}
  }
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);previous?.focus()};
 },[drawerOpen]);
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';localStorage.setItem('limitless-theme',dark?'dark':'light')},[dark]);
 useEffect(()=>{api('/api/me').then((u:User)=>{setView(u.role==='admin'?'week':'day');setUser(u)}).catch(()=>setUser(null)).finally(()=>setChecking(false));api('/api/demo-accounts').then(setAccounts).catch(()=>setAccountError(true))},[]);
 useEffect(()=>{if(!user)api('/api/demo-examples?week='+monday(localDate())).then(data=>setExamples(data.examples)).catch(()=>setExamples([]))},[user]);
 useEffect(()=>{if(user?.role==='admin')api('/api/master').then(setMaster).catch((e:Error)=>setError(e.message));else setMaster([])},[user]);
 useEffect(()=>{if(!user){setSessions([]);return}let active=true;setLoading(true);setError('');api('/api/sessions?week='+week).then(data=>{if(active)setSessions(data.sessions)}).catch((e:Error)=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[week,user]);
 async function refresh(){const data=await api('/api/sessions?week='+week);setSessions(data.sessions)}
 const masterSessions=useMemo(()=>master.map(m=>({id:m.id,date:addDays(week,m.weekday),start:m.start,end:m.end,rbt:m.rbt,bcba:m.bcba,client:m.client,location:m.location,status:(m.rbt?'scheduled':'coverage') as Status,templateId:m.id,recurrence:m.recurrence})),[master,week]);
 const source=sessions;
 const all=[...sessions,...masterSessions];
 const options={rbt:unique(all.map(s=>s.rbt)),bcba:unique(all.map(s=>s.bcba)),client:unique(all.map(s=>s.client)),location:unique(all.map(s=>s.location))};
 const filtered=source.filter(s=>(!filters.rbt||s.rbt===filters.rbt)&&(!filters.bcba||s.bcba===filters.bcba)&&(!filters.client||s.client===filters.client)&&(!filters.location||s.location===filters.location)&&(!filters.day||String((new Date(s.date+'T00:00:00Z').getUTCDay()+6)%7)===filters.day)&&(!filters.assignment||(filters.assignment==='assigned'?!!s.rbt:!s.rbt)));
 const clients=unique(filtered.map(s=>s.client));
 const allDays=[...days,'Sunday'].map((name,i)=>({name,i,date:addDays(week,i)}));
 const selectedDays=allDays.filter(d=>(view==='day'?d.date===focusDate:d.i<6)&&(!filters.day||filters.day===String(d.i)));
 const visibleSessions=filtered.filter(s=>selectedDays.some(d=>d.date===s.date));
 const selectedHours=sessions.filter(s=>(user?.role==='employee'||s.rbt===filters.rbt)&&s.status!=='canceled').reduce((sum,s)=>sum+hours(s),0);
 const coverage=sessions.filter(s=>!s.rbt||s.status==='coverage').filter(s=>s.status!=='canceled').length;
 function changeFilter(key:keyof typeof emptyFilters,value:string){setFilters(f=>({...f,[key]:value}))}
 function startNew(date=focusDate,client=''){setEditing(null);setDraft({...initial,date,client:client||initial.client});setFormError('')}
 function edit(s:Session){if(user?.role!=='admin')return;setEditing(s.id);setDraft({date:s.date,start:s.start,end:s.end,rbt:s.rbt,bcba:s.bcba,client:s.client,location:s.location,status:s.status});setFormError('')}
 async function save(e:React.FormEvent){e.preventDefault();if(!draft)return;setSaving(true);setFormError('');try{await api('/api/sessions'+(editing?'/'+editing:''),{method:editing?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)});setDraft(null);if(monday(draft.date)!==week)selectDate(draft.date);else{setFocusDate(draft.date);await refresh()}}catch(e){setFormError((e as Error).message)}finally{setSaving(false)}}
 async function remove(){if(!editing||!window.confirm('Remove this session from this week?'))return;setSaving(true);try{await api('/api/sessions/'+editing,{method:'DELETE'});setDraft(null);await refresh()}catch(e){setFormError((e as Error).message)}finally{setSaving(false)}}
 async function login(e:React.FormEvent){e.preventDefault();setLoginError('');try{const u=await api('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});setPassword('');setFilters(emptyFilters);setDrawerOpen(false);setView(u.role==='admin'?'week':'day');selectDate(localDate());setUser(u)}catch(e){setLoginError((e as Error).message)}}
 async function logout(){await api('/api/logout',{method:'POST'});setUser(null);setSessions([]);setFilters(emptyFilters)}
 if(checking)return <main><p>Loading your workspace…</p></main>;
 if(!user)return <div className="login-shell"><div className="login-card"><div className="brand"><div className="brand-icon">✳</div><div><strong>limitless<span>ai</span></strong><small>SCHEDULING WORKSPACE</small></div></div><h1>Welcome back</h1><p>Sign in to view your clinic schedule.</p><form onSubmit={login}>{accounts.length>0&&<label>Choose a demo account<select aria-label="Choose a demo account" value={accounts.some(a=>a.username===username)?username:''} onChange={e=>setUsername(e.target.value)}><option value="">Select an account</option><optgroup label="Administrator">{accounts.filter(a=>a.role==='admin').map(a=><option key={a.username} value={a.username}>{a.name} ({a.username})</option>)}</optgroup><optgroup label="RBTs">{accounts.filter(a=>a.discipline==='RBT').sort((a,b)=>a.name.localeCompare(b.name)).map(a=><option key={a.username} value={a.username}>{a.name} ({a.username})</option>)}</optgroup><optgroup label="BCBAs">{accounts.filter(a=>a.discipline==='BCBA').sort((a,b)=>a.name.localeCompare(b.name)).map(a=><option key={a.username} value={a.username}>{a.name} ({a.username})</option>)}</optgroup></select></label>}{accountError&&<p className="account-hint">Account list unavailable. Enter a demo username below.</p>}<label>Username<input autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)}/></label><label htmlFor="login-password">Password</label><div className="password-field"><input id="login-password" type={showPassword?'text':'password'} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} onClick={()=>setShowPassword(!showPassword)}>{showPassword?'Hide':'Show'}</button></div>{loginError&&<div className="error" role="alert">{loginError}</div>}<button className="primary">Sign in</button></form><div className="login-help"><strong>Fictional demo accounts</strong><p>Choose an admin, RBT, or BCBA above. Each employee sees their own assignments.</p>{examples.length>0&&<div className="example-accounts"><span>RBTs with the most slots this week</span>{examples.map(a=><button key={a.username} type="button" className="example-account" onClick={()=>setUsername(a.username)}><span><b>{a.name}</b> <small>({a.username})</small></span><small>{a.slots} slots</small></button>)}</div>}<p>Password for every demo account: <b>demo123</b></p><p>Demo only. Do not use real information.</p></div></div></div>;
 return <div className="app">
 <header className="topbar"><a className="product-mark" href="#schedule" aria-label="Limitless scheduling home"><span className="mark-symbol" aria-hidden="true">L</span><span>Limitless</span></a><div className="top-actions"><button className="icon-button theme" onClick={()=>setDark(!dark)} aria-label={dark?'Switch to light mode':'Switch to dark mode'} title={dark?'Switch to light mode':'Switch to dark mode'}>{dark?'☀':'☾'}</button><span className="user-avatar" aria-hidden="true">{user.name.split(' ').map(part=>part[0]).slice(0,2).join('')}</span><span className="signed-in"><strong>{user.name}</strong><small>{user.role==='admin'?'Administrator':'Team member'}</small></span><button className="secondary sign-out" onClick={logout}>Sign out</button></div></header>
 <nav className="app-rail" aria-label="Workspace"><a href="#schedule" aria-label="Schedule" aria-current="page"><span aria-hidden="true">▦</span></a></nav>
 <main> <div className="dashboard-layout"><section className="workspace" id="schedule" aria-label="Scheduling workspace"><div className="workspace-top"><div className="workspace-title"><h1>{user.role==='admin'?'Schedule':'My schedule'}</h1><span>{view==='day'?'Day view':'Week view'}</span></div>{user.role==='admin'&&<button className="primary add-session" onClick={()=>startNew()}><span aria-hidden="true">＋</span> Add session</button>}<div className="legend"><span><i className="legend-dot scheduled"/>Scheduled</span><span><i className="legend-dot attention"/>Needs coverage</span><span><i className="legend-dot canceled"/>Canceled</span></div></div>
 <div className="toolbar"><div className="schedule-actions"><div className="view-switch" role="group" aria-label="Schedule view"><button aria-pressed={view==='day'} onClick={()=>setView('day')}>Day</button><button aria-pressed={view==='week'} onClick={()=>setView('week')}>Week</button></div><div className="week-selector" role="group" aria-label="Week navigation"><button className="week-arrow" aria-label="Previous week" onClick={()=>selectDate(addDays(focusDate,-7))}>‹</button><button className="week-label" aria-label={'Choose week: '+fmt(week,{month:'short',day:'numeric'})+'  '+fmt(addDays(week,5),{month:'short',day:'numeric',year:'numeric'})} aria-haspopup="dialog" aria-expanded={drawerOpen} aria-controls="schedule-options" onClick={()=>setDrawerOpen(true)}><strong><span className="week-full">{fmt(week,{month:'short',day:'numeric'})} – {fmt(addDays(week,5),{month:'short',day:'numeric',year:'numeric'})}</span><span className="week-short">{fmt(week,{month:'short',day:'numeric'})} – {fmt(addDays(week,5),{month:'short',day:'numeric'})}</span></strong><span aria-hidden="true">⌄</span></button><button className="week-arrow" aria-label="Next week" onClick={()=>selectDate(addDays(focusDate,7))}>›</button></div><button className="today" onClick={()=>selectDate(localDate())}>Today</button></div></div>
 <div id="schedule-filters" className="filters"><div className="filter-label">☷ <span>Filters</span></div>{user.role==='admin'&&<Select label="RBT" value={filters.rbt} values={options.rbt} onChange={v=>changeFilter('rbt',v)}/>}<Select label="BCBA" value={filters.bcba} values={options.bcba} onChange={v=>changeFilter('bcba',v)}/><Select label="Client" value={filters.client} values={options.client} onChange={v=>changeFilter('client',v)}/><Select label="Location" value={filters.location} values={options.location} onChange={v=>changeFilter('location',v)}/><label className="select-wrap"><span className="sr-only">Day of week</span><select aria-label="Day of week" value={filters.day} onChange={e=>changeFilter('day',e.target.value)}><option value="">All days</option>{days.map((d,i)=><option value={String(i)} key={d}>{d}</option>)}</select></label><label className="select-wrap"><span className="sr-only">Assignment status</span><select aria-label="Assignment status" value={filters.assignment} onChange={e=>changeFilter('assignment',e.target.value)}><option value="">All statuses</option><option value="assigned">Assigned</option><option value="unassigned">Unassigned</option></select></label><button className="clear" onClick={()=>setFilters(emptyFilters)}>Clear filters</button></div>
 {user.role==='admin'&&filters.rbt&&<div className="hours-strip weekly-rbt-summary" role="status" aria-live="polite"><div className="weekly-person"><span>RBT weekly hours</span><strong>{filters.rbt}</strong><small>{fmt(week,{month:'short',day:'numeric'})} – {fmt(addDays(week,5),{month:'short',day:'numeric',year:'numeric'})}</small></div><div className="weekly-total"><span>Weekly total</span><strong className="weekly-total-value">{loading?'Updating…':error?'Unavailable':selectedHours.toLocaleString(undefined,{maximumFractionDigits:2})+' hours'}</strong><small>All non-canceled sessions · other filters do not change this total</small></div><button onClick={()=>changeFilter('rbt','')}>View full clinic schedule →</button></div>}
 {user.role==='employee'&&<div className="hours-strip"><span>Individual schedule · <b>{user.name}</b></span><span><b>{loading?'Updating…':error?'Unavailable':selectedHours.toLocaleString(undefined,{maximumFractionDigits:2})+' hours'}</b> scheduled this week</span></div>}

 {error&&<div className="error" role="alert">{error}</div>}
 <div className="calendar-wrap" aria-busy={loading}>{!loading&&visibleSessions.length===0&&<div className="calendar-empty"><strong>No sessions for this selection.</strong> Try another date or <button onClick={()=>setFilters(emptyFilters)}>clear filters</button>.</div>}<WeekCalendar days={selectedDays} sessions={visibleSessions} canEdit={user.role==='admin'} onEdit={item=>{const session=sessions.find(s=>s.id===item.id);if(session)edit(session)}} onAdd={(date,client)=>startNew(date,client)} today={localDate()} view={view}/></div>
 <div className="workspace-footer"><span>◉ &nbsp; All names and schedules are fictional</span><span>{visibleSessions.length} {visibleSessions.length===1?'session':'sessions'} shown</span></div></section></div><footer>Fictional demo data</footer></main>
 {drawerOpen&&<div className="options-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setDrawerOpen(false)}}><aside ref={drawerRef} id="schedule-options" className="options-drawer" role="dialog" aria-modal="true" aria-labelledby="options-title"><div className="options-head"><div><h2 id="options-title">Calendar</h2><p>Choose a date.</p></div><button type="button" className="icon-button" aria-label="Close calendar" onClick={()=>setDrawerOpen(false)}>×</button></div><div className="options-section"><MiniCalendar week={week} today={localDate()} onSelect={selectDate}/><label className="drawer-date">Go to date<input aria-label="Go to date" type="date" value={focusDate} onChange={e=>{if(e.target.value)selectDate(e.target.value)}}/></label></div></aside></div>}
 {draft&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setDraft(null)}}><div ref={dialogRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="modal-head"><div><div className="eyebrow">SCHEDULE MANAGEMENT</div><h2 id="dialog-title">{editing?'Edit session':'Add a session'}</h2><p>Changes apply to this date only.</p></div><button className="icon-button" onClick={()=>setDraft(null)} aria-label="Close dialog">×</button></div><form onSubmit={save}><div className="form-grid"><label>Client<input required maxLength={100} list="client-options" value={draft.client} onChange={e=>setDraft({...draft,client:e.target.value})}/></label><label>BCBA<input required maxLength={100} list="bcba-options" value={draft.bcba} onChange={e=>setDraft({...draft,bcba:e.target.value})}/></label><label>Date<input required type="date" value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label><label>Location<input required maxLength={100} list="location-options" value={draft.location} onChange={e=>setDraft({...draft,location:e.target.value})}/></label><label>Start time<input required type="time" value={draft.start} onChange={e=>setDraft({...draft,start:e.target.value})}/></label><label>End time<input required type="time" value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})}/></label><label>Assigned RBT<select value={draft.rbt||''} onChange={e=>setDraft({...draft,rbt:e.target.value||null})}><option value="">Unassigned</option>{options.rbt.map(x=><option key={x}>{x}</option>)}</select></label><label>Status<select value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value as Status})}><option value="scheduled">Scheduled</option><option value="coverage">Needs coverage</option><option value="canceled">Canceled</option></select></label></div><datalist id="client-options">{options.client.map(x=><option key={x} value={x}/>)}</datalist><datalist id="bcba-options">{options.bcba.map(x=><option key={x} value={x}/>)}</datalist><datalist id="location-options">{options.location.map(x=><option key={x} value={x}/>)}</datalist>{formError&&<div className="error" role="alert">{formError}</div>}<div className="modal-actions">{editing&&<button type="button" className="delete" disabled={saving} onClick={remove}>Remove session</button>}<div/><button type="button" className="secondary" onClick={()=>setDraft(null)}>Cancel</button><button className="primary" disabled={saving}>{saving?'Saving…':'Save session'}</button></div></form></div></div>}
 </div>;
}
function Select({label,value,values,onChange}:{label:string;value:string;values:string[];onChange:(v:string)=>void}){return <label className="select-wrap"><span className="sr-only">{label}</span><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}><option value="">All {label}s</option>{values.map(x=><option key={x}>{x}</option>)}</select></label>}
createRoot(document.getElementById('root')!).render(<App/>);
