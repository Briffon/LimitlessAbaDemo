import {fictionalRbtNames} from './demo-data.ts';
import {users} from './accounts.ts';
import type {CoverageClient,CoverageEmployee} from './coverage.ts';
/** Fictional policy fixtures. Real clinics would supply verified profiles through an integration. */
export function demoEmployees():CoverageEmployee[]{
 const saturday=new Map<string,'even'|'odd'>([['Jordan Ellis','even'],['Avery Brooks','odd']]);for(let i=0;i<24;i+=2)saturday.set(fictionalRbtNames[i],i%4===0?'even':'odd');
 const emergency=new Set(['Thora Easton','Vesper Reed','Yarrow Frost','Whitaker Moss','Zephyr Wells']);
 const preferredClients:Record<string,string[]>={'Maya Chen':['Oliver W.'],'Avery Brooks':['Lily M.'],'Jordan Ellis':['Noah K.']};
 const partTime=new Set(['Thora Easton','Vesper Reed','Xanthe Wilder','Yarrow Frost','Zephyr Wells','Avery Brooks','Maya Chen','Jordan Ellis']);
 return users.filter(u=>u.discipline==='RBT').map((u,i)=>({name:u.name,qualifications:['RBT',...(i%3===0?['behavior-support']:[])],contractedHours:partTime.has(u.name)?20:35,employment:partTime.has(u.name)?'part-time':'full-time',role:'RBT',emergencyCoverage:emergency.has(u.name),preferredClients:preferredClients[u.name]||[],preferredDays:i%2===0?[1,3,5]:[2,4,6],targetHours:partTime.has(u.name)?24:(i%3===0?38:36),maxHours:partTime.has(u.name)?30:45,availableDays:[1,2,3,4,5,6],saturdayParity:saturday.get(u.name),start:i%3===0?'07:00':'08:00',end:i%3===0?'22:00':'21:00'}));
}
export function demoStaff():CoverageEmployee[]{
 const supervisors=users.filter(u=>u.discipline==='BCBA').map((u,i)=>({name:u.name,qualifications:['BCBA'],contractedHours:i%2?28:35,employment:(i%2?'part-time':'full-time') as 'part-time'|'full-time',role:'BCBA',targetHours:i%2?30:36,maxHours:45,availableDays:[1,2,3,4,5,6],start:'07:00',end:'21:00'}));
 return [...demoEmployees(),...supervisors,{name:'Quinn Ellis',qualifications:['Scheduling'],contractedHours:35,employment:'full-time',role:'Scheduling coordinator',targetHours:36,maxHours:40,availableDays:[1,2,3,4,5],start:'07:00',end:'19:00'}];
}
export function demoClient(name:string):CoverageClient{
 if(name==='Intake: No Coverage')return {name,requiredQualifications:['RBT','specialized-intensive'],excludedEmployees:[]};
 if(name==='Intake: River F.')return {name,requiredQualifications:['RBT','behavior-support'],excludedEmployees:['Maya Chen']};
 return {name,requiredQualifications:['RBT'],excludedEmployees:[]};
}
export function eligibilityReasons(employee:string,clientName:string):string[]{
 const person=demoEmployees().find(e=>e.name===employee),client=demoClient(clientName);if(!person)return ['Unknown RBT'];
 const missing=client.requiredQualifications.filter(q=>!person.qualifications.includes(q));return [...(missing.length?['Missing qualifications: '+missing.join(', ')]:[]),...(client.excludedEmployees.includes(employee)?['Client-specific restriction']:[])];
}
