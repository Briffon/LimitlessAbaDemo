import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {placeSessions} from '../../web/src/calendar-layout.ts';
import type {CalendarSession} from '../../web/src/calendar-layout.ts';
const item=(id:number,start:string,end:string):CalendarSession=>({id,start,end,date:'2026-01-05',rbt:'Maya Chen',bcba:'Dr. Rivera',client:'Client',location:'Clinic',status:'scheduled'});
test('timeline groups overlapping intervals and reuses lanes for touching sessions',()=>{
 const result=placeSessions([item(1,'09:00','11:00'),item(2,'09:30','10:00'),item(3,'10:00','12:00'),item(4,'13:00','14:00')]);
 assert.deepEqual(result.map(x=>[x.session.id,x.lane,x.lanes]),[[1,0,2],[2,1,2],[3,1,2],[4,0,1]]);
});
test('timeline reserves enough lanes for three simultaneous sessions',()=>{
 const result=placeSessions([item(1,'09:00','12:00'),item(2,'09:00','10:00'),item(3,'09:30','11:00')]);
 assert.equal(new Set(result.map(x=>x.lane)).size,3);
 assert.ok(result.every(x=>x.lanes===3));
});
