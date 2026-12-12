export type AvailabilityProfile={availableDays:number[];start:string;end:string;saturdayParity?:'even'|'odd'};
/** The alternating-week anchor matches the recurring template generator. */
export function isAvailable(profile:AvailabilityProfile,date:string,start:string,end:string){
 const day=new Date(date+'T00:00:00Z');if(!profile.availableDays.includes(day.getUTCDay())||start<profile.start||end>profile.end)return false;
 if(day.getUTCDay()===6&&profile.saturdayParity){const weeks=Math.floor((day.getTime()-Date.parse('2026-01-05T00:00:00Z'))/(7*86400000)),even=((weeks%2)+2)%2===0;if((profile.saturdayParity==='even')!==even)return false}
 return true;
}
