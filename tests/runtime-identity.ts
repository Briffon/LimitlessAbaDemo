import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';

/** Test servers run in this process. Verify its actual CWD and Git identity before browser assertions. */
export function verifyRuntimeIdentity(){
 const cwd=realpathSync(process.cwd()),runtime=process.platform==='linux'?realpathSync('/proc/self/cwd'):cwd;
 const git=(...args:string[])=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
 const root=realpathSync(git('rev-parse','--show-toplevel')),branch=git('branch','--show-current'),head=git('rev-parse','HEAD');
 assert.equal(runtime,cwd,'Runtime process CWD differs from the test checkout.');assert.equal(cwd,root,'Run browser tests from the repository root.');
 if(process.env.EXPECTED_DEMO_BRANCH)assert.equal(branch,process.env.EXPECTED_DEMO_BRANCH,'Unexpected runtime branch.');
 if(process.env.EXPECTED_DEMO_HEAD)assert.equal(head,process.env.EXPECTED_DEMO_HEAD,'Unexpected runtime HEAD.');
 console.log(`Runtime identity: cwd=${cwd} branch=${branch} head=${head} pid=${process.pid}`);
}
