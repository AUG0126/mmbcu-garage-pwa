(function(){
  const cfg=window.MMBCU_CONFIG;
  const API='https://sheets.googleapis.com/v4/spreadsheets/';
  let token='',tokenExpiresAt=0,tokenClient=null,gridRows=null,raw={maintenance:[],details:[],fuel:[],settings:[],expenses:[],dateReminders:[]};
  const q=s=>`'${String(s).replaceAll("'","''")}'`;
  const col=n=>{let x=n,s='';while(x){x--;s=String.fromCharCode(65+x%26)+s;x=Math.floor(x/26)}return s};
  const nowIso=()=>new Date().toISOString();
  const makeId=p=>`${p}-${new Date().toISOString().replace(/\D/g,'').slice(0,14)}-${crypto.randomUUID().slice(0,6).toUpperCase()}`;
  const DEFAULT_ITEMS=['機油','齒輪油','空濾','火星塞','冷卻液','煞車油（前）','煞車油（後）','汽油精'];
  const DEFAULT_COMMON=new Set(DEFAULT_ITEMS.filter(name=>name!=='汽油精'));
  function configured(){return Boolean(cfg.googleClientId&&cfg.spreadsheetId)}
  function loadGis(){return new Promise((resolve,reject)=>{if(window.google?.accounts?.oauth2)return resolve();const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=resolve;s.onerror=()=>reject(new Error('無法載入 Google 登入服務。'));document.head.appendChild(s)})}
  async function authorize(prompt='consent'){
    if(!configured())throw new Error('Google OAuth 尚未完成設定，目前為 PWA 介面預覽模式。');
    await loadGis();
    return new Promise((resolve,reject)=>{
      tokenClient=google.accounts.oauth2.initTokenClient({client_id:cfg.googleClientId,scope:'https://www.googleapis.com/auth/spreadsheets',callback:r=>{if(r.error)return reject(new Error(r.error_description||r.error));token=r.access_token;tokenExpiresAt=Date.now()+(Number(r.expires_in||3600)-60)*1000;resolve(r)},error_callback:e=>reject(new Error(e?.message||e?.type||'Google 授權視窗無法開啟'))});
      tokenClient.requestAccessToken({prompt});
    });
  }
  async function ensureToken(){if(token&&Date.now()<tokenExpiresAt)return token;await authorize('');return token}
  async function request(path,options={}){
    const access=await ensureToken();
    const res=await fetch(API+encodeURIComponent(cfg.spreadsheetId)+path,{...options,headers:{Authorization:`Bearer ${access}`,'Content-Type':'application/json',...(options.headers||{})}});
    const body=await res.json().catch(()=>({}));
    if(!res.ok){if(res.status===401){token='';tokenExpiresAt=0}throw new Error(body.error?.message||`Google Sheets 回應 ${res.status}`)}
    return body;
  }
  function keepRows(values){return values||[]}
  function bool(v){return v===true||String(v).toLowerCase()==='true'}
  function num(v){const n=Number(v);return Number.isFinite(n)?n:0}
  function date(v){if(!v)return'';const text=String(v).trim(),match=text.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);if(match)return`${match[1]}-${match[2].padStart(2,'0')}-${match[3].padStart(2,'0')}`;const d=new Date(v);return Number.isNaN(d.valueOf())?text.slice(0,10):`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
  function normalize(){
    const detailItems=new Map();raw.details.filter(r=>r[1]&&r[2]&&!bool(r[6])).forEach(r=>{const id=String(r[1]);if(!detailItems.has(id))detailItems.set(id,[]);detailItems.get(id).push(String(r[2]))});
    const maintenance=raw.maintenance.filter(r=>r[0]).map(r=>{const id=String(r[9]),title=r[3]||'未命名項目';return{kind:'maintenance',id:r[9],date:date(r[0]),mileage:num(r[1]),type:r[2]||'保養',title,spec:r[4]||'',amount:num(r[5]),store:r[6]||'',status:r[7]||'已完成',note:r[8]||'',items:detailItems.get(id)||String(title).split('、').map(x=>x.trim()).filter(Boolean),archived:bool(r[13]),createdAt:r[10]||'',updatedAt:r[11]||''}});
    const fuel=raw.fuel.filter(r=>r[0]).map(r=>({kind:'fuel',id:r[0],date:date(r[1]),mileage:num(r[2]),liters:num(r[3]),amount:num(r[4]),unitPrice:num(r[5]),fullTank:bool(r[6]),station:r[7]||'',grade:r[8]||'',distance:num(r[9]),economy:num(r[10]),costPerKm:num(r[11]),note:r[12]||'',title:`${r[7]||'加油'} ${r[8]||''}`.trim(),archived:bool(r[16]),createdAt:r[13]||'',updatedAt:r[14]||''}));
    const expenses=raw.expenses.filter(r=>r[0]).map(r=>({kind:'expense',id:r[0],date:date(r[1]),mileage:0,category:r[2]||'其他',title:r[3]||'未命名支出',amount:num(r[4]),store:r[5]||'',note:r[6]||'',insurer:r[7]||'',policyNumber:r[8]||'',coverage:String(r[9]||'').split('、').filter(Boolean),insuranceStart:date(r[10]),insuranceEnd:date(r[11]),reminderDays:num(r[12])||30,archived:bool(r[16]),createdAt:r[13]||'',updatedAt:r[14]||''}));
    const dateReminders=raw.dateReminders.filter(r=>r[0]&&bool(r[6])&&!bool(r[10])).map(r=>({id:r[0],expenseId:r[1]||'',type:r[2]||'日期',title:r[3]||'到期提醒',dueDate:date(r[4]),warningDays:num(r[5])||30,enabled:true,note:r[7]||'',createdAt:r[8]||'',updatedAt:r[9]||''}));
    const customCategories={},hasCommonConfig=raw.settings.some(r=>r[16]&&r[17]!==''&&r[17]!=null);
    const items=raw.settings.map(r=>r[16]).filter(Boolean).map((name,index)=>({name:String(name),category:customCategories[name]||categorize(name),common:hasCommonConfig?bool(raw.settings[index][17]):DEFAULT_COMMON.has(String(name))}));
    const reminderSettings=raw.settings.filter(r=>r[0]&&(num(r[2])>0||num(r[4])>0)).map(r=>({item:String(r[0]),pattern:r[1]||r[0],intervalKm:num(r[2]),warningKm:num(r[3]),intervalMonths:num(r[4]),warningDays:num(r[5]),enabled:bool(r[14])}));
    return {records:[...maintenance,...fuel,...expenses].sort(sortNewest),items:dedupeItems(items,hasCommonConfig),reminderSettings,dateReminders,preferences:{station:'中油',grade:'95 無鉛汽油'},syncedAt:nowIso()};
  }
  function categorize(name){const n=String(name);if(/機油|齒輪油|汽油精|空濾|火星塞|冷卻液|水箱水/.test(n))return'定期保養';if(/燃燒室|節流閥|噴油嘴|引擎|排氣|進氣/.test(n))return'引擎／進排氣';if(/煞車|來令|碟盤/.test(n))return'煞車系統';if(/輪胎|後輪|前輪|傳動|皮帶|普利|離合器/.test(n))return'傳動／輪胎';if(/燈|電瓶|電池|充電|Keyless|行車紀錄器|喇叭/.test(n))return'電系／燈具';if(/車廂|風鏡|踏板|側柱|中柱|置物|掛鉤|護蓋|車牌/.test(n))return'車身／配件';if(/改裝|升級|避震|卡鉗|拉桿/.test(n))return'改裝';return'其他'}
  function dedupeItems(items,hasCommonConfig=false){const m=new Map();DEFAULT_ITEMS.map(name=>({name,category:categorize(name),common:hasCommonConfig?false:DEFAULT_COMMON.has(name)})).concat(items).forEach(x=>m.set(x.name,{...(m.get(x.name)||{}),...x}));return [...m.values()]}
  function sortNewest(a,b){return String(b.date).localeCompare(String(a.date))||num(b.mileage)-num(a.mileage)}
  async function loadAll(){
    const ranges=[`${q(cfg.sheets.maintenance)}!A2:N`,`${q(cfg.sheets.details)}!A2:G`,`${q(cfg.sheets.fuel)}!A2:Q`,`${q(cfg.sheets.settings)}!A2:R`,`${q(cfg.sheets.expenses)}!A2:Q`,`${q(cfg.sheets.dateReminders)}!A2:K`];
    const params=new URLSearchParams();ranges.forEach(r=>params.append('ranges',r));params.set('valueRenderOption','UNFORMATTED_VALUE');params.set('dateTimeRenderOption','FORMATTED_STRING');
    const body=await request(`/values:batchGet?${params}`);
    raw.maintenance=keepRows(body.valueRanges?.[0]?.values);raw.details=keepRows(body.valueRanges?.[1]?.values);raw.fuel=keepRows(body.valueRanges?.[2]?.values);raw.settings=keepRows(body.valueRanges?.[3]?.values);raw.expenses=keepRows(body.valueRanges?.[4]?.values);raw.dateReminders=keepRows(body.valueRanges?.[5]?.values);
    return normalize();
  }
  function nextRow(rows){let last=0;rows.forEach((r,i)=>{if(r[0]!==''&&r[0]!=null)last=i+1});return last+2}
  function rangeTarget(a1){const match=String(a1).match(/^'((?:''|[^'])+)'![A-Z]+\d+(?::[A-Z]+(\d+))?$/i),single=String(a1).match(/^'((?:''|[^'])+)'![A-Z]+(\d+)$/i);if(match)return{sheet:match[1].replaceAll("''","'"),row:Number(match[2]||String(a1).match(/\d+$/)?.[0]||0)};if(single)return{sheet:single[1].replaceAll("''","'"),row:Number(single[2])};return null}
  async function loadGridRows(){if(gridRows)return gridRows;const body=await request('?fields=sheets(properties(sheetId,title,gridProperties(rowCount)))');gridRows=new Map((body.sheets||[]).map(s=>[s.properties?.title,{sheetId:s.properties?.sheetId,rowCount:num(s.properties?.gridProperties?.rowCount)}]));return gridRows}
  async function ensureGridCapacity(data){const needed=new Map();data.forEach(entry=>{const target=rangeTarget(entry.range);if(target)needed.set(target.sheet,Math.max(needed.get(target.sheet)||0,target.row))});if(!needed.size)return;const grids=await loadGridRows(),requests=[];needed.forEach((required,title)=>{const sheet=grids.get(title);if(!sheet||required<=sheet.rowCount)return;const length=Math.max(500,required-sheet.rowCount);requests.push({appendDimension:{sheetId:sheet.sheetId,dimension:'ROWS',length}});sheet.rowCount+=length});if(requests.length)await request(':batchUpdate',{method:'POST',body:JSON.stringify({requests})})}
  async function batchValues(data){await ensureGridCapacity(data);return request('/values:batchUpdate',{method:'POST',body:JSON.stringify({valueInputOption:'USER_ENTERED',data})})}
  function itemSettingsPlan(extraItems=[],commonNames=null){
    const existing=raw.settings.map(r=>String(r[16]||'').trim()).filter(Boolean),names=[...new Set([...existing,...extraItems.map(x=>String(x||'').trim()).filter(Boolean)])],missing=names.length!==existing.length;
    if(!missing&&commonNames===null)return null;
    const selected=commonNames===null?new Set(raw.settings.filter(r=>r[16]&&bool(r[17])).map(r=>String(r[16]))):new Set(commonNames.map(String));
    if(commonNames===null&&!raw.settings.some(r=>r[16]&&r[17]!==''&&r[17]!=null))DEFAULT_COMMON.forEach(name=>selected.add(name));
    return{names,selected,update:{range:`${q(cfg.sheets.settings)}!Q2:R${names.length+1}`,values:names.map(name=>[name,selected.has(name)])}};
  }
  function applyItemSettings(plan){if(!plan)return;plan.names.forEach((name,index)=>{raw.settings[index]??=[];raw.settings[index][16]=name;raw.settings[index][17]=plan.selected.has(name)})}
  async function saveItemSettings(commonNames,itemNames=[]){const plan=itemSettingsPlan(itemNames,commonNames);if(plan){await batchValues([plan.update]);applyItemSettings(plan)}return{data:normalize()}}
  async function saveReminderSetting(p){
    const item=String(p.item||'').trim(),interval=Number(p.intervalKm),warning=Number(p.warningKm);
    if(!item||!Number.isSafeInteger(interval)||interval<=0||!Number.isSafeInteger(warning)||warning<0||warning>=interval)throw new Error('保養間隔須大於 0，提前提醒公里數須小於間隔且不可為負數。');
    // Re-read row positions before saving; only C:D and O are editable here.
    await loadAll();
    const indexes=raw.settings.map((r,i)=>String(r[0]||'')===item&&(num(r[2])>0||num(r[4])>0)?i:-1).filter(i=>i>=0);
    if(indexes.length>1)throw new Error('試算表有重複的提醒項目，請先合併後再調整。');
    if(!indexes.length)throw new Error('找不到這項提醒設定，請重新同步後再試。');
    const index=indexes[0],row=index+2;
    const data=[{range:`${q(cfg.sheets.settings)}!C${row}:D${row}`,values:[[interval,warning]]}];
    data.push({range:`${q(cfg.sheets.settings)}!O${row}`,values:[[Boolean(p.enabled)]]});
    await batchValues(data);
    raw.settings[index][2]=interval;raw.settings[index][3]=warning;raw.settings[index][14]=Boolean(p.enabled);
    return{data:normalize()};
  }
  async function recomputeFuelMetrics(){
    const active=raw.fuel.map((r,i)=>({r,sheetRow:i+2})).filter(x=>!bool(x.r[16])&&date(x.r[1])&&num(x.r[2])>0).sort((a,b)=>date(a.r[1]).localeCompare(date(b.r[1]))||num(a.r[2])-num(b.r[2]));
    raw.fuel.forEach(r=>{r[9]='';r[10]='';r[11]=''});
    let lastFullMileage=null,liters=0,cost=0;
    active.forEach(x=>{liters+=num(x.r[3]);cost+=num(x.r[4]);if(bool(x.r[6])){if(lastFullMileage!==null&&num(x.r[2])>lastFullMileage&&liters>0){const distance=num(x.r[2])-lastFullMileage;x.r[9]=distance;x.r[10]=distance/liters;x.r[11]=cost/distance}lastFullMileage=num(x.r[2]);liters=0;cost=0}});
    if(raw.fuel.length)await batchValues([{range:`${q(cfg.sheets.fuel)}!J2:L${raw.fuel.length+1}`,values:raw.fuel.map(r=>[r[9]||'',r[10]||'',r[11]||''])}]);
  }
  async function createMaintenance(p){
    const existing=raw.maintenance.find(r=>String(r[9])===String(p.id));if(existing)return{id:p.id,data:normalize(),duplicate:true};
    const id=p.id||makeId('MNT'),time=nowIso(),row=nextRow(raw.maintenance),detailRow=nextRow(raw.details),items=p.items||[];
    const main=[p.date,num(p.mileage),p.type||'保養',items.join('、'),p.spec||'',num(p.amount),p.store||'','已完成',p.note||'',id,time,time,'PWA',false];
    const details=items.map((item,i)=>[`${makeId('DTL')}-${i+1}`,id,item,'',p.spec||'',time,false]);
    const itemPlan=itemSettingsPlan(items),data=[{range:`${q(cfg.sheets.maintenance)}!A${row}:N${row}`,values:[main]}];if(details.length)data.push({range:`${q(cfg.sheets.details)}!A${detailRow}:G${detailRow+details.length-1}`,values:details});if(itemPlan)data.push(itemPlan.update);
    await batchValues(data);raw.maintenance[row-2]=main;details.forEach((r,i)=>raw.details[detailRow-2+i]=r);applyItemSettings(itemPlan);return{id,data:normalize()};
  }
  async function createFuel(p){
    const existing=raw.fuel.find(r=>String(r[0])===String(p.id));if(existing)return{id:p.id,data:normalize(),duplicate:true};
    const id=p.id||makeId('FUL'),time=nowIso(),row=nextRow(raw.fuel),unit=num(p.amount)/num(p.liters);
    const fuel=[id,p.date,num(p.mileage),num(p.liters),num(p.amount),unit,Boolean(p.fullTank),p.station||'中油',p.grade||'95 無鉛汽油','','','',p.note||'',time,time,'PWA',false];
    const data=[{range:`${q(cfg.sheets.fuel)}!A${row}:Q${row}`,values:[fuel]}];let maintenanceResult=null;
    if(p.additive){const mRow=nextRow(raw.maintenance),dRow=nextRow(raw.details),mId=makeId('MNT'),m=[p.date,num(p.mileage),'保養','汽油精',p.additiveSpec||'',num(p.additiveAmount),p.station||'中油','已完成','隨本次加油加入汽油精',mId,time,time,'PWA',false],d=[`${makeId('DTL')}-1`,mId,'汽油精','',p.additiveSpec||'',time,false];data.push({range:`${q(cfg.sheets.maintenance)}!A${mRow}:N${mRow}`,values:[m]},{range:`${q(cfg.sheets.details)}!A${dRow}:G${dRow}`,values:[d]});maintenanceResult={mRow,dRow,m,d}}
    await batchValues(data);raw.fuel[row-2]=fuel;if(maintenanceResult){raw.maintenance[maintenanceResult.mRow-2]=maintenanceResult.m;raw.details[maintenanceResult.dRow-2]=maintenanceResult.d}await recomputeFuelMetrics();return{id,data:normalize()};
  }
  async function updateMaintenance(p){
    const i=raw.maintenance.findIndex(r=>String(r[9])===String(p.id));if(i<0)throw new Error('找不到要更新的保養紀錄。');
    const old=raw.maintenance[i],time=nowIso(),items=p.items||[],main=[p.date,num(p.mileage),p.type||'保養',items.join('、'),p.spec||'',num(p.amount),p.store||'',old[7]||'已完成',p.note||'',old[9],old[10]||time,time,old[12]||'PWA',bool(old[13])];
    const detailIndexes=[];raw.details.forEach((r,index)=>{if(String(r[1])===String(p.id)&&!bool(r[6]))detailIndexes.push(index)});
    const activeDetails=detailIndexes.map(index=>raw.details[index]),sameDetails=activeDetails.length===items.length&&activeDetails.every((r,index)=>String(r[2])===String(items[index])&&String(r[4]||'')===String(p.spec||''));
    const data=[{range:`${q(cfg.sheets.maintenance)}!A${i+2}:N${i+2}`,values:[main]}];let detailRow=0,details=[];
    if(!sameDetails){detailRow=nextRow(raw.details);details=items.map((item,index)=>[`${makeId('DTL')}-${index+1}`,p.id,item,'',p.spec||'',time,false]);data.push(...detailIndexes.map(index=>({range:`${q(cfg.sheets.details)}!G${index+2}`,values:[[true]]})));if(details.length)data.push({range:`${q(cfg.sheets.details)}!A${detailRow}:G${detailRow+details.length-1}`,values:details})}
    const itemPlan=itemSettingsPlan(items);if(itemPlan)data.push(itemPlan.update);
    await batchValues(data);raw.maintenance[i]=main;if(!sameDetails){detailIndexes.forEach(index=>raw.details[index][6]=true);details.forEach((r,index)=>raw.details[detailRow-2+index]=r)}applyItemSettings(itemPlan);return{id:p.id,data:normalize()};
  }
  async function updateFuel(p){
    const i=raw.fuel.findIndex(r=>String(r[0])===String(p.id));if(i<0)throw new Error('找不到要更新的加油紀錄。');
    const old=raw.fuel[i],time=nowIso(),liters=num(p.liters),fuel=[old[0],p.date,num(p.mileage),liters,num(p.amount),liters?num(p.amount)/liters:0,Boolean(p.fullTank),p.station||'中油',p.grade||'95 無鉛汽油','','','',p.note||'',old[13]||time,time,old[15]||'PWA',bool(old[16])];
    await batchValues([{range:`${q(cfg.sheets.fuel)}!A${i+2}:Q${i+2}`,values:[fuel]}]);raw.fuel[i]=fuel;await recomputeFuelMetrics();return{id:p.id,data:normalize()};
  }
  function reminderRow(p,time,old=[]){return[old[0]||`RMD-${p.id}`,p.id,'保險',`${p.title||'保險'}到期`,p.insuranceEnd,num(p.reminderDays)||30,true,p.note||'',old[8]||time,time,false]}
  async function createExpense(p){
    const existing=raw.expenses.find(r=>String(r[0])===String(p.id));if(existing)return{id:p.id,data:normalize(),duplicate:true};
    const id=p.id||makeId('EXP'),time=nowIso(),row=nextRow(raw.expenses),expense=[id,p.date,p.category||'其他',p.title||'未命名支出',num(p.amount),p.store||'',p.note||'',p.insurer||'',p.policyNumber||'',(p.coverage||[]).join('、'),p.insuranceStart||'',p.insuranceEnd||'',num(p.reminderDays)||30,time,time,'PWA',false],data=[{range:`${q(cfg.sheets.expenses)}!A${row}:Q${row}`,values:[expense]}];let reminder=null,reminderSheetRow=0;
    if(p.category==='保險'&&p.insuranceEnd){reminderSheetRow=nextRow(raw.dateReminders);reminder=reminderRow({...p,id},time);data.push({range:`${q(cfg.sheets.dateReminders)}!A${reminderSheetRow}:K${reminderSheetRow}`,values:[reminder]})}
    await batchValues(data);raw.expenses[row-2]=expense;if(reminder)raw.dateReminders[reminderSheetRow-2]=reminder;return{id,data:normalize()};
  }
  async function updateExpense(p){
    const i=raw.expenses.findIndex(r=>String(r[0])===String(p.id));if(i<0)throw new Error('找不到要更新的其他支出紀錄。');
    const old=raw.expenses[i],time=nowIso(),expense=[old[0],p.date,p.category||'其他',p.title||'未命名支出',num(p.amount),p.store||'',p.note||'',p.insurer||'',p.policyNumber||'',(p.coverage||[]).join('、'),p.insuranceStart||'',p.insuranceEnd||'',num(p.reminderDays)||30,old[13]||time,time,old[15]||'PWA',bool(old[16])],ri=raw.dateReminders.findIndex(r=>String(r[1])===String(p.id)&&!bool(r[10])),data=[{range:`${q(cfg.sheets.expenses)}!A${i+2}:Q${i+2}`,values:[expense]}];let reminder=null,reminderSheetRow=0;
    if(p.category==='保險'&&p.insuranceEnd){if(ri>=0){reminder=reminderRow(p,time,raw.dateReminders[ri]);reminderSheetRow=ri+2}else{reminder=reminderRow(p,time);reminderSheetRow=nextRow(raw.dateReminders)}data.push({range:`${q(cfg.sheets.dateReminders)}!A${reminderSheetRow}:K${reminderSheetRow}`,values:[reminder]})}else if(ri>=0)data.push({range:`${q(cfg.sheets.dateReminders)}!K${ri+2}`,values:[[true]]});
    await batchValues(data);raw.expenses[i]=expense;if(reminder)raw.dateReminders[reminderSheetRow-2]=reminder;else if(ri>=0)raw.dateReminders[ri][10]=true;return{id:p.id,data:normalize()};
  }
  async function archive(kind,id,archived=true){
    const isFuel=kind==='fuel',isExpense=kind==='expense',rows=isFuel?raw.fuel:isExpense?raw.expenses:raw.maintenance,idIndex=isFuel||isExpense?0:9,archiveIndex=isFuel||isExpense?16:13,sheet=isFuel?cfg.sheets.fuel:isExpense?cfg.sheets.expenses:cfg.sheets.maintenance,i=rows.findIndex(r=>String(r[idIndex])===String(id));if(i<0)throw new Error('找不到紀錄。');const row=i+2,data=[{range:`${q(sheet)}!${col(archiveIndex+1)}${row}`,values:[[archived]]}];let ri=-1;if(isExpense){ri=raw.dateReminders.findIndex(r=>String(r[1])===String(id)&&bool(r[10])!==Boolean(archived));if(ri>=0)data.push({range:`${q(cfg.sheets.dateReminders)}!K${ri+2}`,values:[[archived]]})}await batchValues(data);rows[i][archiveIndex]=archived;if(ri>=0)raw.dateReminders[ri][10]=archived;if(isFuel)await recomputeFuelMetrics();return normalize();
  }
  function disconnect(){const oldToken=token;token='';tokenExpiresAt=0;if(oldToken&&window.google?.accounts?.oauth2&&tokenClient)try{google.accounts.oauth2.revoke(oldToken,()=>{})}catch(_){}}
  window.MMBCUSheets={configured,authorize,loadAll,createMaintenance,createFuel,createExpense,updateMaintenance,updateFuel,updateExpense,saveItemSettings,saveReminderSetting,archive,disconnect,categorize};
})();
