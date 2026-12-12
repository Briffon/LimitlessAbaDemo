import {DatabaseSync} from 'node:sqlite';
import {seedRestrictionExamples} from './restriction-demo.ts';
import {seedAvailabilityDistribution} from './availability-demo.ts';
if(process.env.DEMO_MODE!=='true')throw Error('Set DEMO_MODE=true to add fictional sample data.');
const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const db=new DatabaseSync('demo.sqlite');
try{const first=seedRestrictionExamples(db,today);const extra=seedAvailabilityDistribution(db,today);console.log(JSON.stringify([...first,...extra],null,2))}finally{db.close()}
