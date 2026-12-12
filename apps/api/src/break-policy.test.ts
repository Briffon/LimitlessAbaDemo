import {test} from 'node:test';
import assert from 'node:assert/strict';
import {breaksSatisfied} from './break-policy.ts';
test('configured break policy requires a sufficient gap before exceeding working limit',()=>{
 const policy={afterHours:6,minimumMinutes:30};assert.equal(breaksSatisfied([{start:'08:00',end:'12:00'},{start:'12:15',end:'15:00'}],policy),false);assert.equal(breaksSatisfied([{start:'08:00',end:'12:00'},{start:'12:30',end:'15:00'}],policy),true);
});
