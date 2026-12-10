import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {DatabaseSync} from 'node:sqlite';
import {addFictionalSchedule} from './demo-data.ts';

test('adding fictional schedules backfills existing weeks without replacing user edits or duplicating data',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE master_sessions(id INTEGER PRIMARY KEY, weekday INTEGER,start TEXT,end TEXT,rbt TEXT,bcba TEXT,client TEXT,location TEXT,recurrence TEXT);
 CREATE TABLE schedule_weeks(week TEXT PRIMARY KEY);
 CREATE TABLE schedule_sessions(id INTEGER PRIMARY KEY,date TEXT,start TEXT,end TEXT,rbt TEXT,bcba TEXT,client TEXT,location TEXT,status TEXT,template_id INTEGER);
 INSERT INTO schedule_weeks VALUES('2026-01-05');
 INSERT INTO schedule_sessions VALUES(1,'2026-01-05','08:30','11:00','Briar Bellwood','Dr. Example','Existing client','Clinic','scheduled',NULL);`);
 addFictionalSchedule(db);
 const original=db.prepare('SELECT status FROM schedule_sessions WHERE id=1').get() as {status:string};
 assert.equal(original.status,'scheduled');
 const newRow=db.prepare("SELECT status,rbt FROM schedule_sessions WHERE client='Azura H.' AND date='2026-01-05'").get() as {status:string;rbt:string|null};
 assert.equal(newRow.status,'coverage');assert.equal(newRow.rbt,null);
 const count=(db.prepare('SELECT COUNT(*) n FROM schedule_sessions').get() as {n:number}).n;
 assert.ok(count>190);
 addFictionalSchedule(db);
 assert.equal((db.prepare('SELECT COUNT(*) n FROM schedule_sessions').get() as {n:number}).n,count);
 db.close();
});

test('follow-up migration skips deleted or canceled original visits in existing weeks',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE master_sessions(id INTEGER PRIMARY KEY, weekday INTEGER,start TEXT,end TEXT,rbt TEXT,bcba TEXT,client TEXT,location TEXT,recurrence TEXT);
 CREATE TABLE schedule_weeks(week TEXT PRIMARY KEY);
 CREATE TABLE schedule_sessions(id INTEGER PRIMARY KEY,date TEXT,start TEXT,end TEXT,rbt TEXT,bcba TEXT,client TEXT,location TEXT,status TEXT,template_id INTEGER);
 CREATE TABLE demo_seed_migrations(version TEXT PRIMARY KEY);
 INSERT INTO demo_seed_migrations VALUES('fictional-volume-v1');
 INSERT INTO schedule_weeks VALUES('2026-01-05');
 INSERT INTO schedule_sessions VALUES(1,'2026-01-05','08:30','11:00','Soren Hartley','Dr. Example','Belen V.','Clinic','canceled',NULL);
 INSERT INTO schedule_sessions VALUES(2,'2026-01-05','08:30','11:00','Briar Bellwood','Dr. Example','Azura H.','Clinic','scheduled',NULL);`);
 addFictionalSchedule(db);
 assert.equal((db.prepare("SELECT count(*) n FROM schedule_sessions WHERE client='Belen V.'").get() as {n:number}).n,1);
 assert.equal((db.prepare("SELECT count(*) n FROM schedule_sessions WHERE client='Alba A.'").get() as {n:number}).n,0);
 assert.ok((db.prepare("SELECT count(*) n FROM schedule_sessions WHERE client='Azura H.'").get() as {n:number}).n>=2);
 db.close();
});
