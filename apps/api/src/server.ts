import {DatabaseSync} from 'node:sqlite';
import {createApp} from './app.ts';
if(process.env.DEMO_MODE && process.env.DEMO_MODE!=='true') throw Error('Production mode is not implemented');
const db=new DatabaseSync('demo.sqlite');
createApp(db).listen(Number(process.env.PORT||3978),'127.0.0.1',()=>console.log('Demo API listening on localhost'));
