const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context={globalThis:{}};
vm.runInNewContext(fs.readFileSync('dist/analytics-utils.js','utf8'),context,{filename:'analytics-utils.js'});
const api=context.globalThis.MMBCUAnalytics;
const records=[
  {id:'a',date:'2025-12-20',kind:'maintenance',type:'保養',mileage:19000,amount:500},
  {id:'b',date:'2026-01-10',kind:'maintenance',type:'保養',mileage:19500,amount:600},
  {id:'c',date:'2026-10-02',kind:'fuel',mileage:22500,amount:141},
  {id:'d',date:'2026-10-09',kind:'maintenance',type:'維修',mileage:22750,amount:1880},
  {id:'e',date:'2023-06-11',kind:'maintenance',type:'購車成本',mileage:0,amount:116000}
];
assert.equal(api.filterRecords(records,'month','2026-10-27').length,2);
assert.equal(api.filterRecords(records,'year','2026-10-27').length,3);
assert.equal(api.filterRecords(records,'all','2026-10-27').length,5);
const daily=api.trendBuckets(api.filterRecords(records,'month','2026-10-27'),'month','2026-10-27');
assert.equal(daily.title,'每日支出');
assert.equal(daily.buckets.length,31);
assert.equal(daily.buckets[8].amount,1880);
const monthly=api.trendBuckets(api.filterRecords(records,'year','2026-10-27'),'year','2026-10-27');
assert.equal(monthly.title,'每月支出');
assert.equal(monthly.buckets[9].amount,2021);
const yearly=api.trendBuckets(records,'all','2026-10-27');
assert.equal(yearly.title,'每年支出');
assert.deepEqual(Array.from(yearly.buckets,x=>x.label),['2025','2026']);
assert.equal(yearly.buckets.reduce((sum,bucket)=>sum+bucket.amount,0),3121);
assert.equal(api.periodDistance(records,api.filterRecords(records,'month','2026-10-27'),'month','2026-10-27'),3250);
assert.equal(api.periodDistance(records,api.filterRecords(records,'year','2026-10-27'),'year','2026-10-27'),3750);
assert.equal(api.periodDistance(records,records,'all','2026-10-27'),22750);
assert.equal(api.shiftAnchor('month','2026-01-15',-1),'2025-12-01');
assert.equal(api.shiftAnchor('year','2026-10-27',-1),'2025-01-01');
assert.equal(api.periodLabel('month','2026-10-27'),'2026 年 10 月');
const compare=api.comparison(records,'year','2026-10-27');
assert.equal(compare.current,2621);
assert.equal(compare.previous,500);
assert.equal(compare.difference,2121);
console.log('analytics-utils tests passed');
