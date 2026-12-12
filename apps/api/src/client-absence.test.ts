import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createScheduleStore} from './schedule.ts';
import {createCoverageService} from './coverage-service.ts';
import {resetDemo} from './demo-reset.ts';

test('planned client absences cancel generated visits and exclude candidates',()=>{
 const db=new DatabaseSync(':memory:'),store=createScheduleStore(db),svc=createCoverageService(db,store);db.prepare('INSERT INTO client_absences(client,start_date,end_date,reason) VALUES(?,?,?,?)').run('Oliver W.','2026-12-07','2026-12-07','Fictional absence');const session=store.list('2026-12-07').find(s=>s.client==='Oliver W.'&&s.date==='2026-12-07')!;assert.equal(session.status,'canceled');assert.throws(()=>store.save({...session,status:'scheduled'},session.id),/planned absence/);const candidates=svc.recommendations(session.id).candidates;assert.ok(candidates.every(c=>!c.eligible&&c.reasons.includes('Client has a planned absence')));db.close();
});
test('reset includes a planned absence and no active sessions for that client on the date',()=>{
 const db=new DatabaseSync(':memory:'),fresh=new DatabaseSync(':memory:'),store=createScheduleStore(db);createCoverageService(db,store);resetDemo(db,fresh,'2026-12-07');const absence=db.prepare('SELECT client,start_date AS date FROM client_absences').get() as {client:string;date:string};assert.ok(absence);const sessions=store.list(absence.date).filter(s=>s.client===absence.client&&s.date===absence.date);assert.ok(sessions.length>0);assert.ok(sessions.every(s=>s.status==='canceled'));db.close();fresh.close();
});
