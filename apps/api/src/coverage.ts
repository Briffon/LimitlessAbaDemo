import type {Session} from './schedule.ts';
import {duration,mondayOf} from './schedule.ts';
import {demoOvertimePolicy} from './overtime-policy.ts';
import {isAvailable} from './availability-policy.ts';
import {breaksSatisfied} from './break-policy.ts';

/** Fictional configuration. These values are demo policy, not clinical guidance. */
export type CoverageEmployee={name:string; qualifications:string[]; targetHours:number; maxHours:number; availableDays:number[]; start:string; end:string; preferredClients?:string[];preferredDays?:number[];emergencyCoverage?:boolean;contractedHours?:number;employment?:'full-time'|'part-time';role?:string;saturdayParity?:'even'|'odd'};
export type CoverageClient={name:string; requiredQualifications:string[]; excludedEmployees:string[]; primary?:string; secondary?:string;authorizedWeeklyHours?:number;desiredWeeklyHours?:number;supervisingBcba?:string;preferredDays?:number[];preferredLocation?:string};
export type CoverageRequest={date:string;start:string;end:string;client:string;excludeId?:number;templateId?:number|null;currentEmployee?:string|null;bcba?:string};
export type CoverageWeights={familiarity:number;continuity:number;deficit:number;preference:number;gap:number;overtime:number;consistency:number;disruption:number};
export const defaultCoverageWeights:CoverageWeights={familiarity:3,continuity:5,deficit:1,preference:2,gap:1,overtime:2,consistency:3,disruption:2};
export type CoverageCandidate={employee:string;eligible:boolean;reasons:string[];score:number|null;weeklyHours:number;projectedHours:number;components:Record<string,number>};
const overlap=(a:{start:string;end:string},b:{start:string;end:string})=>a.start<b.end&&b.start<a.end;
/** Hard exclusions are evaluated before preferences; no ineligible worker receives a score. */
export function recommendCoverage(request:CoverageRequest, employees:CoverageEmployee[],client:CoverageClient,sessions:Session[],blocked:(employee:string,request:CoverageRequest)=>string[],weights:CoverageWeights=defaultCoverageWeights):CoverageCandidate[]{
 const week=mondayOf(request.date),length=duration(request.start,request.end);
 if(!(length>0)||client.name!==request.client)throw Error('Invalid coverage request.');
 return employees.map(employee=>{
  const active=sessions.filter(s=>s.status!=='canceled'&&s.rbt===employee.name&&s.id!==request.excludeId);
  const weekly=active.filter(s=>mondayOf(s.date)===week);
  const weeklyHours=weekly.reduce((n,s)=>n+duration(s.start,s.end),0),projectedHours=weeklyHours+length;
  const reasons=[...blocked(employee.name,request)];
  if(sessions.some(s=>s.status!=='canceled'&&s.id!==request.excludeId&&s.client===request.client&&s.date===request.date&&overlap(s,request)))reasons.push('Client has an overlapping appointment');
  if(!isAvailable(employee,request.date,request.start,request.end)) reasons.push('Outside configured availability');
  if(active.some(s=>s.date===request.date&&overlap(s,request)))reasons.push('Overlapping appointment');
  if(!breaksSatisfied([...active.filter(s=>s.date===request.date),request]))reasons.push('Configured break requirement');
  if(client.excludedEmployees.includes(employee.name))reasons.push('Client-specific restriction');
  const missing=client.requiredQualifications.filter(q=>!employee.qualifications.includes(q));
  if(missing.length)reasons.push('Missing qualifications: '+missing.join(', '));
  if(projectedHours>employee.maxHours)reasons.push('Exceeds maximum weekly hours');
  if(reasons.length)return {employee:employee.name,eligible:false,reasons,score:null,weeklyHours,projectedHours,components:{}};
  const familiarity=active.filter(s=>s.client===client.name).length;
  const continuity=employee.name===client.primary?2:employee.name===client.secondary?1:0;
  const matchingSeries=request.templateId?active.filter(s=>s.templateId===request.templateId).length:0;
  const preferenceMatches=Number(employee.preferredClients?.includes(client.name)||false)+Number(employee.preferredDays?.includes(new Date(request.date+'T00:00:00Z').getUTCDay())||false);
  const sameDay=active.filter(s=>s.date===request.date);
  const adjacent=sameDay.some(s=>s.end===request.start||s.start===request.end);
  const components={familiarity:Math.min(familiarity,5)*weights.familiarity,continuity:continuity*weights.continuity,deficit:Math.min(Math.max(employee.targetHours-weeklyHours,0),10)*weights.deficit,preference:preferenceMatches*weights.preference,gap:(adjacent?1:0)*weights.gap,overtime:-Math.max(0,projectedHours-demoOvertimePolicy.thresholdHours)*weights.overtime,consistency:Math.min(matchingSeries,5)*weights.consistency,disruption:(employee.name===request.currentEmployee?1:0)*weights.disruption};
  return {employee:employee.name,eligible:true,reasons:[`Available; meets qualifications; ${Math.max(0,employee.targetHours-weeklyHours).toFixed(1)} hours below target`,...(familiarity?[`Familiar with client (${familiarity} recorded sessions)`]:[]),...(continuity?['Assigned continuity therapist']:[]),...(matchingSeries?[`Assigned to ${matchingSeries} other occurrences of this series`]:[]),...(preferenceMatches?['Matches recorded scheduling preferences']:[]),...(employee.emergencyCoverage?['Emergency coverage volunteer']:[]),...(employee.name===request.currentEmployee?['Preserves current assignment']:[])],score:Object.values(components).reduce((a,b)=>a+b,0),weeklyHours,projectedHours,components};
 }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||(b.score??0)-(a.score??0)||a.employee.localeCompare(b.employee));
}
