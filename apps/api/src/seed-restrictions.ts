import {DatabaseSync} from 'node:sqlite';
import {seedRestrictionExamples} from './restriction-demo.ts';
if(process.env.DEMO_MODE!=='true')throw Error('Set DEMO_MODE=true to add fictional sample data.');
const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const db=new DatabaseSync('demo.sqlite');
try{console.log(JSON.stringify(seedRestrictionExamples(db,today),null,2))}finally{db.close()}
