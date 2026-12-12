import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recommendCoverage,type CoverageEmployee,type CoverageClient} from './coverage.ts';
import type {Session} from './schedule.ts';
const employee=(name:string,overrides:Partial<CoverageEmployee>={}):CoverageEmployee=>({name,qualifications:['RBT'],targetHours:30,maxHours:40,availableDays:[1,2,3,4,5],start:'08:00',end:'18:00',...overrides});
const client:CoverageClient={name:'Fictional client',requiredQualifications:['RBT'],excludedEmployees:[],primary:'A'};
const request={date:'2026-12-07',start:'09:00',end:'12:00',client:client.name};
const visit=(overrides:Partial<Session>={}):Session=>({id:1,date:request.date,start:'09:30',end:'10:30',rbt:'B',bcba:'BCBA',client:'Another client',location:'Clinic',status:'scheduled',templateId:null,...overrides});
test('coverage ranks valid familiar primary staff and explains hard exclusions',()=>{
 const candidates=recommendCoverage(request,[employee('A'),employee('B'),employee('C',{qualifications:[]}),employee('D',{maxHours:2})],client,[visit()],()=>[]);
 assert.equal(candidates[0].employee,'A');assert.equal(candidates[0].eligible,true);assert.match(candidates[0].reasons.join(' '),/continuity/);
 for(const [name,reason] of [['B','Overlapping'],['C','qualifications'],['D','maximum']]){const c=candidates.find(x=>x.employee===name)!;assert.equal(c.score,null);assert.match(c.reasons.join(' '),new RegExp(reason))}
});
test('availability, client restrictions and approved leave exclude rather than rank',()=>{
 const candidates=recommendCoverage(request,[employee('A'),employee('B',{availableDays:[2]}),employee('C')],{...client,excludedEmployees:['C']},[],name=>name==='A'?['Approved time off']:[]);
 assert.ok(candidates.every(x=>!x.eligible&&x.score===null));assert.match(candidates.find(x=>x.employee==='A')!.reasons[0],/time off/);assert.match(candidates.find(x=>x.employee==='B')!.reasons[0],/availability/);assert.match(candidates.find(x=>x.employee==='C')!.reasons[0],/restriction/);
});
test('edited appointment is excluded from conflict and hour calculation',()=>{
 const c=recommendCoverage({...request,excludeId:1},[employee('B')],client,[visit()],()=>[])[0];assert.equal(c.eligible,true);assert.equal(c.projectedHours,3);
});

test('a conflicting client appointment excludes every candidate',()=>{
 const clash=visit({id:8,rbt:'Other',client:client.name});const candidates=recommendCoverage(request,[employee('A'),employee('B')],client,[clash],()=>[]);assert.ok(candidates.every(c=>!c.eligible&&c.reasons.includes('Client has an overlapping appointment')));
});

test('other weeks contribute familiarity and recurring consistency without inflating weekly hours',()=>{
 const earlier=visit({id:9,date:'2026-11-30',rbt:'A',client:client.name,templateId:7,start:'09:00',end:'12:00'}),result=recommendCoverage({...request,templateId:7},[employee('A'),employee('B')],{...client,primary:undefined},[earlier],()=>[]),a=result.find(x=>x.employee==='A')!;assert.equal(result[0].employee,'A');assert.equal(a.weeklyHours,0);assert.ok(a.components.familiarity>0&&a.components.consistency>0);assert.match(a.reasons.join(' '),/other occurrences/);
});

test('recorded employee preferences contribute visible preference points',()=>{
 const preferred=employee('A',{preferredClients:[client.name],preferredDays:[1]}),result=recommendCoverage(request,[preferred],client,[],()=>[])[0];assert.equal(result.components.preference,4);assert.match(result.reasons.join(' '),/scheduling preferences/);
});

test('emergency volunteers are identified only after eligibility is checked',()=>{
 const volunteer=employee('A',{emergencyCoverage:true}),eligible=recommendCoverage(request,[volunteer],client,[],()=>[])[0],blocked=recommendCoverage(request,[volunteer],client,[],()=>['Approved time off'])[0];assert.ok(eligible.reasons.includes('Emergency coverage volunteer'));assert.equal(blocked.eligible,false);assert.equal(blocked.score,null);
});
