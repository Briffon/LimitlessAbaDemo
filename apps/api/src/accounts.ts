import {fictionalRbtNames,fictionalBcbaNames} from './demo-data.ts';

export type User={username:string;name:string;role:'admin'|'employee';discipline?:'RBT'|'BCBA'};
export const users:User[]=[
 {username:'admin',name:'Demo Manager',role:'admin'},
 {username:'quinn',name:'Quinn Ellis',role:'admin'},
 {username:'maya',name:'Maya Chen',role:'employee',discipline:'RBT'},
 {username:'jordan',name:'Jordan Ellis',role:'employee',discipline:'RBT'},
 {username:'avery',name:'Avery Brooks',role:'employee',discipline:'RBT'},
 {username:'elena',name:'Dr. Elena Rivera',role:'employee',discipline:'BCBA'},
 {username:'sam',name:'Dr. Sam Patel',role:'employee',discipline:'BCBA'}

];
for(const [names,discipline] of [[fictionalRbtNames,'RBT'],[fictionalBcbaNames,'BCBA']] as const){
 for(const name of names){
  if(users.some(user=>user.name===name))continue;
  const username=name.replace(/^Dr\.\s*/,'').toLowerCase().trim().replace(/\s+/g,'.');
  if(users.some(user=>user.username===username))throw Error('Duplicate fictional demo username');
  users.push({username,name,role:'employee',discipline});
 }
}
