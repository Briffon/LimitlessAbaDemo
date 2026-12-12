import React,{useEffect,useState} from 'react';
type Item={id:number;employee:string;start_date:string;end_date:string;note:string;status:'pending'|'approved'|'denied'};
type Props={role:'admin'|'employee';today:string;api:(url:string,options?:RequestInit)=>Promise<any>;onChanged:()=>void};
const display=(s:string)=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'));
const post=(body:object):RequestInit=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
export function TimeOffPage({role,today,api,onChanged}:Props){
 const [items,setItems]=useState<Item[]>([]),[startDate,setStartDate]=useState(today),[endDate,setEndDate]=useState(today),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const refresh=()=>api('/api/time-off').then(setItems);
 useEffect(()=>{refresh().catch((e:Error)=>setError(e.message))},[]);
 async function act(url:string,body:object,success:string){setBusy(true);setError('');setNotice('');try{await api(url,post(body));await refresh();onChanged();setNotice(success);if(url==='/api/time-off')setNote('')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const row=(item:Item)=><div className="blackout-row" key={item.id}><div><strong>{role==='admin'?item.employee:'Time-off request'}</strong><span>{display(item.start_date)}{item.end_date!==item.start_date?' – '+display(item.end_date):''}</span>{item.note&&<span>{item.note}</span>}<small className={'blackout-status '+item.status}>{item.status}</small></div>{role==='admin'&&item.status==='pending'&&<div className="blackout-review"><button disabled={busy} onClick={()=>act('/api/time-off/'+item.id+'/review',{status:'approved'},'Request approved.')}>Approve</button><button disabled={busy} onClick={()=>act('/api/time-off/'+item.id+'/review',{status:'denied'},'Request denied.')}>Deny</button></div>}</div>;
 const pending=items.filter(x=>x.status==='pending'),history=items.filter(x=>x.status!=='pending');
 return <section className="unavailability-page" aria-labelledby="time-off-title"><div className="unavailability-heading"><div><h1 id="time-off-title">Time off</h1><p>{role==='admin'?'Review requests for specific days off.':'Request specific days off for manager approval.'}</p></div><a href="#schedule" className="secondary unavailability-back">← Schedule</a></div><div className="unavailability-content">
 {error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="time-off-notice" role="status">{notice}</div>}
 {role==='employee'&&<form className="blackout-form" onSubmit={e=>{e.preventDefault();act('/api/time-off',{startDate,endDate,note},'Request sent to management for review.')}}><h3>Request time off</h3><label>First day<input type="date" required value={startDate} onChange={e=>setStartDate(e.target.value)}/></label><label>Last day<input type="date" required value={endDate} onChange={e=>setEndDate(e.target.value)}/></label><label>Note (optional)<textarea maxLength={500} value={note} onChange={e=>setNote(e.target.value)} /></label><button className="primary" disabled={busy}>Send request</button><p>All dates in the range are included. Please use fictional details in this demo.</p></form>}
 <section className="blackout-list"><h3>{role==='admin'?'Pending requests':'My pending requests'}</h3><p>{role==='admin'?'Existing appointments must be resolved before approving time off.':'Your manager reviews each request.'}</p>{pending.length?pending.map(row):<p>No pending requests.</p>}</section>
 <section className="blackout-list"><h3>Request history</h3>{history.length?history.map(row):<p>No reviewed requests yet.</p>}</section>
 </div></section>;
}
