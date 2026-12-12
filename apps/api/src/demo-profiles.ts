import {fictionalRbtNames} from './demo-data.ts';
import {users} from './accounts.ts';
import type {CoverageClient,CoverageEmployee} from './coverage.ts';
/** Fictional policy fixtures. Real clinics would supply verified profiles through an integration. */
export function demoEmployees():CoverageEmployee[]{
 const saturday=new Map<string,'even'|'odd'>([['Jordan Ellis','even'],['Avery Brooks','odd']]);for(let i=0;i<24;i+=2)saturday.set(fictionalRbtNames[i],i%4===0?'even':'odd');
 const partTime=new Set(['Thora Easton','Vesper Reed','Xanthe Wilder','Yarrow Frost','Zephyr Wells','Avery Brooks','Maya Chen','Jordan Ellis']);
 return users.filter(u=>u.discipline==='RBT').map((u,i)=>({name:u.name,qualifications:['RBT',...(i%3===0?['behavior-support']:[])],contractedHours:partTime.has(u.name)?20:35,employment:partTime.has(u.name)?'part-time':'full-time',role:'RBT',targetHours:partTime.has(u.name)?24:(i%3===0?38:36),maxHours:partTime.has(u.name)?30:45,availableDays:[1,2,3,4,5,6],saturdayParity:saturday.get(u.name),start:'00:00',end:'23:59'}));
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
