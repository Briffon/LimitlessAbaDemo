import express from 'express';
import { DatabaseSync } from 'node:sqlite';
if (process.env.DEMO_MODE && process.env.DEMO_MODE !== 'true') throw Error('Production mode is not implemented');
const db = new DatabaseSync('demo.sqlite');
db.exec("CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY, day TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, employee TEXT, client TEXT NOT NULL, location TEXT NOT NULL)");
const count = db.prepare('SELECT count(*) AS n FROM sessions').get() as {n:number};
if (!count.n) {
 const insert = db.prepare('INSERT INTO sessions(day,start,end,employee,client,location) VALUES(?,?,?,?,?,?)');
 const rows: [string,string,string,string|null,string,string][] = [
 ['Monday','09:00','12:00','Maya Chen','Client A','North clinic'],
 ['Monday','13:00','16:00','Jordan Ellis','Client B','North clinic'],
 ['Tuesday','09:00','12:00','Maya Chen','Client C','South clinic'],
 ['Wednesday','10:00','13:00',null,'Client A','North clinic'],
 ['Thursday','13:00','16:00','Jordan Ellis','Client D','South clinic'],
 ['Friday','09:00','12:00','Avery Brooks','Client B','North clinic']];
 for(const row of rows) insert.run(...row);
}
const app=express();
app.get('/api/sessions',(_req,res)=>res.json(db.prepare('SELECT * FROM sessions ORDER BY id').all()));
app.get('/api/health',(_req,res)=>res.json({ok:true,mode:'local-demo'}));
app.listen(Number(process.env.PORT||3978),'127.0.0.1',()=>console.log('Demo API listening on localhost'));
