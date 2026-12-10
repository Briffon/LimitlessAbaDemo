export type CalendarSession={id:number;date:string;start:string;end:string;rbt:string|null;bcba:string;client:string;location:string;status:'scheduled'|'coverage'|'canceled'};
export const minutes=(value:string)=>Number(value.slice(0,2))*60+Number(value.slice(3));
type Placed={session:CalendarSession;lane:number;lanes:number};
export function placeSessions(sessions:CalendarSession[]):Placed[]{
 const sorted=[...sessions].sort((a,b)=>minutes(a.start)-minutes(b.start)||minutes(b.end)-minutes(a.end)||a.id-b.id);
 const groups:CalendarSession[][]=[];let group:CalendarSession[]=[],end=-1;
 for(const s of sorted){if(group.length&&minutes(s.start)>=end){groups.push(group);group=[];end=-1}group.push(s);end=Math.max(end,minutes(s.end))}
 if(group.length)groups.push(group);
 return groups.flatMap(items=>{const laneEnds:number[]=[],placed=items.map(session=>{let lane=laneEnds.findIndex(x=>x<=minutes(session.start));if(lane<0)lane=laneEnds.length;laneEnds[lane]=minutes(session.end);return {session,lane,lanes:0}});return placed.map(p=>({...p,lanes:laneEnds.length}))});
}
