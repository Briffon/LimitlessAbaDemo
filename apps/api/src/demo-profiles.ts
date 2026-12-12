import {users} from './accounts.ts';
import type {CoverageClient,CoverageEmployee} from './coverage.ts';
/** Fictional policy fixtures. Real clinics would supply verified profiles through an integration. */
export function demoEmployees():CoverageEmployee[]{
 return users.filter(u=>u.discipline==='RBT').map((u,i)=>({name:u.name,qualifications:['RBT',...(i%3===0?['behavior-support']:[])],targetHours:i%4===0?24:36,maxHours:i%4===0?36:40,availableDays:[1,2,3,4,5,6],start:'08:00',end:'18:00'}));
}
export function demoClient(name:string):CoverageClient{
 if(name==='Intake: River F.')return {name,requiredQualifications:['RBT','behavior-support'],excludedEmployees:['Maya Chen']};
 return {name,requiredQualifications:['RBT'],excludedEmployees:[]};
}
export function eligibilityReasons(employee:string,clientName:string):string[]{
 const person=demoEmployees().find(e=>e.name===employee),client=demoClient(clientName);if(!person)return ['Unknown RBT'];
 const missing=client.requiredQualifications.filter(q=>!person.qualifications.includes(q));return [...(missing.length?['Missing qualifications: '+missing.join(', ')]:[]),...(client.excludedEmployees.includes(employee)?['Client-specific restriction']:[])];
}
