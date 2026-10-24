const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const context={console};
context.globalThis=context;
vm.runInNewContext(fs.readFileSync('dist/reminder-utils.js','utf8'),context,{filename:'reminder-utils.js'});

const records=[
  {id:'old-strong',kind:'expense',category:'保險',title:'機車險',coverage:['強制險'],insuranceEnd:'2026-06-12',reminderDays:30},
  {id:'new-strong',kind:'expense',category:'保險',title:'機車險',coverage:['強制險'],insuranceEnd:'2027-06-12',reminderDays:30},
  {id:'old-voluntary',kind:'expense',category:'保險',title:'機車險',coverage:['第三人責任險','超額責任險'],insuranceEnd:'2026-06-27',reminderDays:30},
  {id:'new-voluntary',kind:'expense',category:'保險',title:'機車險',coverage:['第三人責任險','駕駛人傷害險'],insuranceEnd:'2027-06-27',reminderDays:60}
];
const result=context.MMBCUReminders.latestInsuranceReminders(records,[]);
assert.equal(result.length,2);
assert.deepEqual(Array.from(result.map(x=>x.title)),['強制險到期','任意險到期']);
assert.equal(result.find(x=>x.group==='強制險').expenseId,'new-strong');
assert.equal(result.find(x=>x.group==='任意險').expenseId,'new-voluntary');
assert.equal(result.find(x=>x.group==='任意險').warningDays,60);

const bundled=context.MMBCUReminders.latestInsuranceReminders([{id:'bundle',kind:'expense',category:'保險',title:'年度保單',coverage:['強制險','第三人責任險'],insuranceEnd:'2028-01-01'}],[]);
assert.equal(bundled.length,2,'同一張綜合保單應同時提供強制險與任意險提醒');

console.log('reminder-utils tests passed');
