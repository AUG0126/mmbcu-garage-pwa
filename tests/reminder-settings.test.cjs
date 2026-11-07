const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const writes=[];
const existing=['冷卻液','冷卻液|水箱水',10000,800,12,30,'=FORMULA',null,null,null,null,null,null,null,true,null,'機油',true];
const rows=[existing,[],['黃色欄位可自行調整',null,null,null,null,null,null,null,null,null,null,null,null,null,false]];rows[1][16]='齒輪油';rows[1][17]=true;
let fail=false;
const google={accounts:{oauth2:{initTokenClient({callback}){return{requestAccessToken(){callback({access_token:'test',expires_in:3600})}}}}}};
const window={google,MMBCU_CONFIG:{googleClientId:'c',spreadsheetId:'s',sheets:{settings:'設定'}}};
vm.runInNewContext(fs.readFileSync('dist/sheets-adapter.js','utf8'),{window,google,URLSearchParams,console,fetch:async(url,options={})=>{
  let body={};
  if(url.includes('values:batchGet'))body={valueRanges:[{},{},{},{values:structuredClone(rows)}]};
  else if(url.includes('?fields='))body={sheets:[{properties:{sheetId:4,title:'設定',gridProperties:{rowCount:500}}}]};
  else{if(fail)return{ok:false,status:500,json:async()=>({error:{message:'test failure'}})};const batch=JSON.parse(options.body);writes.push(batch);for(const update of batch.data){const [,start,columnEnd]=update.range.match(/!([A-Z]+)(\d+)(?::[A-Z]+\d+)?$/)||[];const row=Number(columnEnd)-2;rows[row]??=[];const col=start==='A'?0:start==='C'?2:14;update.values[0].forEach((v,i)=>rows[row][col+i]=v)}}
  return{ok:true,status:200,json:async()=>body};
}});
(async()=>{
  const api=window.MMBCUSheets;
  const first=await api.loadAll();assert.equal(first.reminderSettings.length,1,'spreadsheet instruction rows must not become reminders');
  const updated=await api.saveReminderSetting({item:'冷卻液',intervalKm:12000,warningKm:600,enabled:false});
  assert.deepEqual(writes[0].data.map(x=>x.range),["'設定'!C2:D2","'設定'!O2"]);
  assert.equal(updated.data.reminderSettings[0].enabled,false);
  assert.equal(updated.data.reminderSettings[0].pattern,'冷卻液|水箱水');
  assert.equal(updated.data.reminderSettings[0].intervalMonths,12);
  assert.equal(rows[0][6],'=FORMULA');assert.equal(rows[0][16],'機油');
  const countBeforeMissing=writes.length;
  await assert.rejects(api.saveReminderSetting({item:'不存在',intervalKm:5000,warningKm:0,enabled:true}),/找不到/);
  assert.equal(writes.length,countBeforeMissing);
  const enabled=await api.saveReminderSetting({item:'冷卻液',intervalKm:12000,warningKm:600,enabled:true});
  assert.equal(enabled.data.reminderSettings[0].enabled,true);assert.equal(enabled.data.reminderSettings.length,1);
  const count=writes.length;
  for(const value of [-1,0,1.5,Infinity])await assert.rejects(api.saveReminderSetting({item:'機油',intervalKm:value,warningKm:0,enabled:true}));
  await assert.rejects(api.saveReminderSetting({item:'機油',intervalKm:1000,warningKm:1000,enabled:true}));
  assert.equal(writes.length,count);
  fail=true;await assert.rejects(api.saveReminderSetting({item:'冷卻液',intervalKm:5000,warningKm:100,enabled:false}));
  fail=false;const after=await api.loadAll();assert.equal(after.reminderSettings[0].intervalKm,12000);assert.equal(after.reminderSettings[0].enabled,true);
  rows.push([...rows[0]]);await assert.rejects(api.saveReminderSetting({item:'冷卻液',intervalKm:5000,warningKm:100,enabled:true}),/重複/);
  console.log('reminder-settings tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
