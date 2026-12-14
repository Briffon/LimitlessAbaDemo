export type BreakPolicy={afterHours:number;minimumMinutes:number};
// Fictional clinic setting. Qualifying gaps are inferred; separately recorded breaks reserve time.
export const demoBreakPolicy:BreakPolicy={afterHours:6,minimumMinutes:30};
const minutes=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3));
export function breaksSatisfied(slots:{start:string;end:string}[],policy:BreakPolicy=demoBreakPolicy){
 let worked=0,end:number|undefined;
 for(const slot of [...slots].sort((a,b)=>a.start.localeCompare(b.start))){const start=minutes(slot.start),finish=minutes(slot.end);if(end!==undefined&&start-end>=policy.minimumMinutes)worked=0;worked+=(finish-start)/60;if(worked>policy.afterHours)return false;end=Math.max(end??0,finish)}
 return true;
}
