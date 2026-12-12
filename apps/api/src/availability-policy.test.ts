import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {demoEmployees} from './demo-profiles.ts';
import {isAvailable} from './availability-policy.ts';

test('alternating Saturday availability matches templates and is enforced across editing paths',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),coverage=createCoverageService(db,store),even=store.list('2026-12-07'),odd=store.list('2026-12-14'),profile=demoEmployees().find(p=>p.name==='Arden Vale')!;
 for(const row of [...even,...odd].filter(s=>s.rbt&&s.date.endsWith('12')||s.rbt&&s.date.endsWith('19'))){const employee=demoEmployees().find(p=>p.name===row.rbt)!;assert.ok(isAvailable(employee,row.date,row.start,row.end),`${row.rbt} is unavailable on ${row.date}`)}
 assert.equal(isAvailable(profile,'2026-12-12','19:00','20:00'),true);assert.equal(isAvailable(profile,'2026-12-19','19:00','20:00'),false);
 const input={date:'2026-12-19',start:'19:00',end:'20:00',rbt:null,bcba:'Dr. Elena Rivera',client:'Fictional Saturday',location:'North Clinic',status:'coverage' as const},session=store.save(input);
 assert.throws(()=>store.save({...input,rbt:profile.name,status:'scheduled'},session.id),/outside configured availability/);assert.match(coverage.recommendations(session.id).candidates.find(c=>c.employee===profile.name)!.reasons.join(' '),/availability/);db.close();
});
