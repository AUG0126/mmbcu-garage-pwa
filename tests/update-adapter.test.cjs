const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');

const writes = [];
const gridWrites = [];
const fixtures = {
  maintenance: [[],['2026/10/08',22750,'維修','鈉離子電瓶','NA+ NaCR7/B',1880,'二輪','已完成','原備註','MNT-1','2026-10-08T00:00:00Z','2026-10-08T00:00:00Z','PWA',false]],
  details: [['DTL-1','MNT-1','鈉離子電瓶','','NA+ NaCR7/B','2026-10-08T00:00:00Z',false]],
  fuel: [['FUL-1','2026-10-01',22600,4.5,140,31.11,true,'中油','95 無鉛汽油','','','','原加油備註','2026-10-01T00:00:00Z','2026-10-01T00:00:00Z','PWA',false]],
  settings: []
};

const google = {accounts:{oauth2:{initTokenClient({callback}){return{requestAccessToken(){callback({access_token:'test',expires_in:3600})}}}}}};
const window = {MMBCU_CONFIG:{googleClientId:'client',spreadsheetId:'sheet',sheets:{maintenance:'保養',details:'明細',fuel:'加油',settings:'設定',expenses:'其他支出',dateReminders:'日期提醒'}},google};
const context = {
  window,google,console,URLSearchParams,crypto:{randomUUID},
  fetch:async(url,options={})=>{
    if(String(url).includes('values:batchGet'))return{ok:true,status:200,json:async()=>({valueRanges:[{values:fixtures.maintenance},{values:fixtures.details},{values:fixtures.fuel},{values:fixtures.settings}]})};
    if(String(url).includes('?fields=sheets('))return{ok:true,status:200,json:async()=>({sheets:[
      {properties:{sheetId:1,title:'保養',gridProperties:{rowCount:2}}},
      {properties:{sheetId:2,title:'明細',gridProperties:{rowCount:2}}},
      {properties:{sheetId:3,title:'加油',gridProperties:{rowCount:500}}},
      {properties:{sheetId:4,title:'設定',gridProperties:{rowCount:100}}},
      {properties:{sheetId:5,title:'其他支出',gridProperties:{rowCount:500}}},
      {properties:{sheetId:6,title:'日期提醒',gridProperties:{rowCount:200}}}
    ]})};
    if(String(url).includes(':batchUpdate')&&!String(url).includes('/values:batchUpdate')){gridWrites.push(JSON.parse(options.body));return{ok:true,status:200,json:async()=>({})}}
    writes.push(JSON.parse(options.body));return{ok:true,status:200,json:async()=>({})};
  }
};
vm.runInNewContext(fs.readFileSync('dist/sheets-adapter.js','utf8'),context,{filename:'sheets-adapter.js'});

(async()=>{
  const api=window.MMBCUSheets;
  await api.authorize('');
  const initial=await api.loadAll();
  assert.equal(initial.records.length,2);
  assert.deepEqual(Array.from(initial.records.find(r=>r.id==='MNT-1').items),['鈉離子電瓶']);
  assert.equal(initial.records.find(r=>r.id==='MNT-1').date,'2026-10-08');

  const maintenance=await api.updateMaintenance({id:'MNT-1',date:'2026-10-09',mileage:22760,type:'維修',items:['鈉離子電瓶','電瓶檢查'],spec:'新規格',amount:1900,store:'新店家',note:'後補完成'});
  const updatedMaintenance=maintenance.data.records.find(r=>r.id==='MNT-1');
  assert.equal(maintenance.data.records.filter(r=>r.id==='MNT-1').length,1);
  assert.equal(updatedMaintenance.title,'鈉離子電瓶、電瓶檢查');
  assert.equal(updatedMaintenance.store,'新店家');
  assert.equal(updatedMaintenance.note,'後補完成');
  assert.ok(writes.at(-1).data.some(x=>x.range.includes("'保養'!A3:N3")));
  assert.ok(writes.at(-1).data.some(x=>x.range.includes("'明細'!G2")));
  assert.ok(writes.at(-1).data.some(x=>x.range.includes("'設定'!Q2:R")),'new custom maintenance items should persist in settings');
  assert.ok(gridWrites.some(batch=>batch.requests.some(x=>x.appendDimension?.sheetId===1)),'maintenance sheet should auto-expand before row 3 is written');
  assert.ok(gridWrites.some(batch=>batch.requests.some(x=>x.appendDimension?.sheetId===2)),'details sheet should auto-expand before row 3 is written');

  const beforeSimpleUpdate=writes.length;
  await api.updateMaintenance({id:'MNT-1',date:'2026-10-10',mileage:22770,type:'維修',items:['鈉離子電瓶','電瓶檢查'],spec:'新規格',amount:1900,store:'新店家',note:'只改里程'});
  assert.equal(writes.length,beforeSimpleUpdate+1);
  assert.equal(writes.at(-1).data.length,1,'items/spec unchanged should only update the main row');
  assert.ok(writes.at(-1).data[0].range.includes("'保養'!A3:N3"));

  const itemSettings=await api.saveItemSettings(['機油','電瓶檢查'],['機油','電瓶檢查']);
  assert.equal(itemSettings.data.items.find(x=>x.name==='機油').common,true);
  assert.equal(itemSettings.data.items.find(x=>x.name==='電瓶檢查').common,true);
  assert.equal(itemSettings.data.items.find(x=>x.name==='鈉離子電瓶').common,false);
  assert.ok(writes.at(-1).data.some(x=>x.range.includes("'設定'!Q2:R")),'common item selection should write to settings');

  const fuel=await api.updateFuel({id:'FUL-1',date:'2026-10-02',mileage:22610,liters:5,amount:160,fullTank:false,station:'中油',grade:'95 無鉛汽油',note:'加油後補'});
  const updatedFuel=fuel.data.records.find(r=>r.id==='FUL-1');
  assert.equal(fuel.data.records.filter(r=>r.id==='FUL-1').length,1);
  assert.equal(updatedFuel.unitPrice,32);
  assert.equal(updatedFuel.note,'加油後補');
  assert.equal(updatedFuel.fullTank,false);

  const expense=await api.createExpense({id:'EXP-1',date:'2026-10-24',category:'保險',title:'年度強制險',amount:1200,store:'保險公司',note:'測試',insurer:'測試產險',policyNumber:'P-001',coverage:['強制險','第三人責任險'],insuranceStart:'2026-10-24',insuranceEnd:'2027-10-23',reminderDays:30});
  const createdExpense=expense.data.records.find(r=>r.id==='EXP-1');
  assert.equal(createdExpense.category,'保險');
  assert.deepEqual(Array.from(createdExpense.coverage),['強制險','第三人責任險']);
  assert.equal(expense.data.dateReminders.length,1);
  assert.ok(writes.at(-1).data.some(x=>x.range.includes("'其他支出'!A2:Q2")));
  assert.ok(writes.at(-1).data.some(x=>x.range.includes("'日期提醒'!A2:K2")));

  const changedExpense=await api.updateExpense({...createdExpense,date:'2026-10-25',amount:1300,insuranceEnd:'2027-10-24',reminderDays:60});
  assert.equal(changedExpense.data.records.find(r=>r.id==='EXP-1').amount,1300);
  assert.equal(changedExpense.data.dateReminders[0].warningDays,60);

  const archived=await api.archive('expense','EXP-1',true);
  assert.equal(archived.records.find(r=>r.id==='EXP-1').archived,true,'archived records must remain inspectable for restore');
  assert.equal(archived.dateReminders.length,0,'archiving an insurance expense should disable its date reminder');
  const restored=await api.archive('expense','EXP-1',false);
  assert.equal(restored.records.find(r=>r.id==='EXP-1').archived,false,'restoring should clear archived flag');
  assert.equal(restored.dateReminders.length,1,'restoring an insurance expense should re-enable its date reminder');
  console.log('update-adapter tests passed');
})().catch(error=>{console.error(error);process.exitCode=1});
