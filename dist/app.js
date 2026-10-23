(function(){
  'use strict';
  const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const money=n=>new Intl.NumberFormat('zh-TW',{maximumFractionDigits:0}).format(Number(n)||0);
  const dec=(n,d=1)=>Number.isFinite(Number(n))?Number(n).toFixed(d):'—';
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
  const ts=()=>new Date().toISOString();
  const safe=s=>String(s??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const DEMO={
    records:[
      {kind:'maintenance',id:'DEMO-1',date:'2026-10-09',mileage:22750,type:'維修',title:'鈉離子電瓶',amount:1880,store:'示範車業',note:''},
      {kind:'fuel',id:'DEMO-F3',date:'2026-10-02',mileage:22590,title:'中油 95 無鉛汽油',station:'中油',grade:'95 無鉛汽油',liters:4.82,amount:153,unitPrice:31.74,fullTank:true,distance:151,economy:31.33,costPerKm:1.01,note:''},
      {kind:'maintenance',id:'DEMO-2',date:'2026-09-09',mileage:22291,type:'保養',title:'機油、齒輪油',amount:600,store:'',note:''},
      {kind:'fuel',id:'DEMO-F2',date:'2026-09-03',mileage:22439,title:'中油 95 無鉛汽油',station:'中油',grade:'95 無鉛汽油',liters:4.68,amount:148,unitPrice:31.62,fullTank:true,distance:146,economy:31.2,costPerKm:1.01,note:''},
      {kind:'maintenance',id:'DEMO-3',date:'2026-07-18',mileage:21264,type:'保養',title:'機油、齒輪油',amount:600,store:'',note:''},
      {kind:'maintenance',id:'DEMO-4',date:'2026-07-09',mileage:21072,type:'維修',title:'傳動前後組整備',amount:3900,store:'',note:''},
      {kind:'fuel',id:'DEMO-F1',date:'2026-06-28',mileage:22293,title:'中油 95 無鉛汽油',station:'中油',grade:'95 無鉛汽油',liters:4.73,amount:150,unitPrice:31.71,fullTank:true,note:''},
      {kind:'maintenance',id:'DEMO-5',date:'2026-05-20',mileage:20245,type:'保養',title:'機油、齒輪油',amount:600,store:'',note:''},
      {kind:'maintenance',id:'DEMO-6',date:'2025-08-09',mileage:14993,type:'保養',title:'燃燒室清洗、節流閥清洗、噴油嘴清洗、火星塞、冷卻液、空濾、機油、齒輪油',amount:3000,store:'',note:''},
      {kind:'maintenance',id:'DEMO-7',date:'2024-12-08',mileage:11500,type:'保養',title:'水箱冷卻液',amount:159,store:'',note:''},
      {kind:'maintenance',id:'DEMO-8',date:'2023-06-12',mileage:0,type:'購車成本',title:'牽新車',amount:116000,store:'',note:''}
    ],
    items:['機油','齒輪油','空濾','火星塞','冷卻液','煞車油（前）','煞車油（後）','汽油精','燃燒室清洗','節流閥清洗','噴油嘴清洗','輪胎（前、後）','電瓶','傳動前後組整備'].map(name=>({name,category:MMBCUSheets.categorize(name),common:['機油','齒輪油','空濾','火星塞','冷卻液','煞車油（前）','煞車油（後）'].includes(name)})),
    reminderSettings:[
      {item:'機油',pattern:'機油',intervalKm:1000,warningKm:200,intervalMonths:0,warningDays:0,enabled:true},
      {item:'齒輪油',pattern:'齒輪油',intervalKm:2000,warningKm:300,intervalMonths:0,warningDays:0,enabled:true},
      {item:'空濾',pattern:'空濾',intervalKm:5000,warningKm:500,intervalMonths:0,warningDays:0,enabled:true},
      {item:'火星塞',pattern:'火星塞',intervalKm:5000,warningKm:500,intervalMonths:0,warningDays:0,enabled:true},
      {item:'冷卻液',pattern:'冷卻液|水箱水',intervalKm:10000,warningKm:800,intervalMonths:12,warningDays:30,enabled:true}
    ],preferences:{station:'中油',grade:'95 無鉛汽油'},syncedAt:null
  };
  const state={data:structuredClone(DEMO),connected:false,demo:true,view:'home',recordKind:'all',recordYear:'all',recordSort:'desc',search:'',entryKind:'maintenance',selectedItems:new Set(),queue:[],draft:null};
  let db,installPrompt=null;

  function openDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open('mmbcu-garage',1);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('kv'))d.createObjectStore('kv');if(!d.objectStoreNames.contains('queue'))d.createObjectStore('queue',{keyPath:'queueId'})};req.onsuccess=()=>{db=req.result;resolve(db)};req.onerror=()=>reject(req.error)})}
  function idbGet(store,key){return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
  function idbSet(store,key,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
  function queuePut(value){return new Promise((resolve,reject)=>{const tx=db.transaction('queue','readwrite');tx.objectStore('queue').put(value);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
  function queueDelete(id){return new Promise((resolve,reject)=>{const tx=db.transaction('queue','readwrite');tx.objectStore('queue').delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
  function queueAll(){return new Promise((resolve,reject)=>{const r=db.transaction('queue').objectStore('queue').getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}

  async function boot(){
    setupInstallPrompt();bind();setDefaults();
    try{await openDb();const cached=await idbGet('kv','payload');if(cached){state.data=cached;state.demo=!cached.live}state.queue=await queueAll();const draft=await idbGet('kv','draft');if(draft)state.draft=draft}catch(e){console.warn('Local cache unavailable',e)}
    renderAll();setTimeout(()=>$('#splash').classList.add('hide'),880);
    if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
    window.addEventListener('online',()=>{setConnection('pending','網路已恢復 · 可重新同步');if(state.connected)syncQueue()});
    window.addEventListener('offline',()=>setConnection('pending','離線模式 · 新增內容會保存在手機'));
  }
  function bind(){
    $$('[data-nav]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.nav)));
    $('#addButton').onclick=()=>$('#addChooser').showModal();
    $$('[data-open-form]').forEach(b=>b.onclick=()=>openEntry(b.dataset.openForm));
    $$('[data-close-entry]').forEach(b=>b.onclick=()=>closeEntry());
    $('#settingsButton').onclick=()=>$('#settingsDialog').showModal();$$('[data-close-settings]').forEach(b=>b.onclick=()=>$('#settingsDialog').close());
    $('#connectButton').onclick=connect;$('#settingsConnectButton').onclick=connect;$('#syncButton').onclick=refresh;$('#retryQueueButton').onclick=syncQueue;
    $('#installButton').onclick=installApp;$('#settingsInstallButton').onclick=installApp;
    $('#recordSearch').oninput=e=>{state.search=e.target.value.trim().toLowerCase();renderRecords()};
    $('#recordKinds').onclick=e=>{const b=e.target.closest('[data-kind]');if(!b)return;state.recordKind=b.dataset.kind;$$('#recordKinds .chip').forEach(x=>x.classList.toggle('active',x===b));renderRecords()};
    $('#recordYear').onchange=e=>{state.recordYear=e.target.value;renderRecords()};$('#recordSort').onchange=e=>{state.recordSort=e.target.value;renderRecords()};
    $('#statsPeriod').onchange=renderStats;$('#entryForm').addEventListener('submit',saveEntry);
    $('#itemSearch').oninput=e=>renderItemPicker(e.target.value.trim().toLowerCase());
    $('#customItemButton').onclick=addCustomItem;$('#additiveToggle').onchange=e=>$('#additiveFields').hidden=!e.target.checked;
    ['liters','fuelAmount'].forEach(n=>$(`[name="${n}"]`).addEventListener('input',renderUnitPrice));
    $('#detailDialog').addEventListener('click',e=>{if(e.target===$('#detailDialog'))$('#detailDialog').close()});
    $('#defaultStation').onchange=savePreferences;$('#defaultGrade').onchange=savePreferences;
  }
  function isStandalone(){return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}
  function setupInstallPrompt(){
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;updateInstallUI()});
    window.addEventListener('appinstalled',()=>{installPrompt=null;updateInstallUI();toast('MMBCU GARAGE 已安裝到手機')});
    updateInstallUI();
  }
  function updateInstallUI(){
    const installed=isStandalone(),banner=$('#installBanner'),status=$('#installStatus'),button=$('#settingsInstallButton');
    if(!banner||!status||!button)return;
    banner.hidden=installed||!installPrompt;
    status.textContent=installed?'已安裝為手機 APP':installPrompt?'可以安裝到主畫面':'若未出現安裝按鈕，請使用 Chrome 選單的「安裝應用程式」';
    button.hidden=installed;
    button.textContent=installPrompt?'安裝到手機':'查看安裝方式';
  }
  async function installApp(){
    if(isStandalone()){toast('已經以手機 APP 模式開啟');return}
    if(!installPrompt){toast('請開啟 Chrome 選單，選擇「安裝應用程式」');return}
    installPrompt.prompt();
    const choice=await installPrompt.userChoice;
    if(choice.outcome==='accepted'){installPrompt=null;updateInstallUI()}else toast('已取消安裝，可隨時再試');
  }
  function setDefaults(){const d=today();$('[name="date"]').value=d;$('[name="fuelDate"]').value=d}
  function navigate(view){state.view=view;$$('.screen').forEach(s=>s.classList.toggle('active',s.dataset.screen===view));$$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.nav===view));$('#mainContent').focus({preventScroll:true});scrollTo({top:0,behavior:'smooth'});if(view==='records')renderRecords();if(view==='reminders')renderReminders();if(view==='stats')renderStats()}
  function setConnection(kind,text){const strip=$('#connectionStrip');strip.className=`connection-strip ${kind||''}`;$('#connectionText').textContent=text;$('#settingsConnection').textContent=text}
  async function connect(){
    if(!MMBCUSheets.configured()){toast('OAuth 用戶端尚待建立；目前先驗證 PWA 介面與離線功能。');return}
    setConnection('pending','正在連接 Google 帳號…');
    try{await MMBCUSheets.authorize('');state.connected=true;await refresh();toast('Google 試算表已連接')}catch(e){setConnection('error',e.message);toast(e.message)}
  }
  async function refresh(){
    if(!state.connected){toast('目前使用快取／預覽資料');return}
    setConnection('pending','正在同步 Google 試算表…');
    try{const payload=await MMBCUSheets.loadAll();payload.live=true;state.data=payload;state.demo=false;await idbSet('kv','payload',payload);setConnection('','已同步 · '+new Date().toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}));await syncQueue();renderAll()}catch(e){setConnection('error','同步失敗 · '+e.message);toast('仍保留上次快取資料')}
  }
  function renderAll(){renderHome();renderRecords();renderReminders();renderStats();renderItems();renderQueueStatus();$('#defaultStation').value=state.data.preferences?.station||'中油';$('#defaultGrade').value=state.data.preferences?.grade||'95 無鉛汽油';if(state.demo)setConnection('pending','PWA 預覽模式 · 正式資料尚未連接')}
  function activeRecords(){return state.data.records.filter(r=>!r.archived)}
  function currentMileage(){return Math.max(0,...activeRecords().map(r=>Number(r.mileage)||0))}
  function renderHome(){
    const records=activeRecords().sort(sortDesc),mileage=currentMileage(),latest=records[0];$('#currentMileage').textContent=money(mileage);$('#latestUpdate').textContent='最後更新 '+(latest?.date||'—');
    const intervals=records.filter(r=>r.kind==='fuel'&&r.economy>0);const lastFuel=intervals[0];$('#metricEconomy').textContent=lastFuel?dec(lastFuel.economy,1):'—';$('#metricCostKm').textContent=lastFuel?dec(lastFuel.costPerKm,2):'—';
    const now=new Date(),ym=now.toISOString().slice(0,7),y=String(now.getFullYear());$('#metricMonth').textContent='$'+money(records.filter(r=>r.date?.startsWith(ym)&&r.type!=='購車成本').reduce((s,r)=>s+Number(r.amount||0),0));$('#metricYear').textContent='$'+money(records.filter(r=>r.date?.startsWith(y)&&r.type!=='購車成本').reduce((s,r)=>s+Number(r.amount||0),0));
    const reminders=computeReminders(),next=reminders[0];$('#nextServiceCard').innerHTML=next?`<div class="service-top"><div><p class="eyebrow">NEXT SERVICE</p><h3>${safe(next.item)}</h3></div><strong>${next.status==='已到期'?'已超過 '+money(Math.abs(next.kmLeft||0))+' km':'剩餘約 '+money(Math.max(0,next.kmLeft||0))+' km'}</strong></div><div class="progress"><i style="width:${Math.min(100,Math.max(8,next.progress))}%"></i></div><button class="text-button" data-reminder-add="${safe(next.item)}">立即新增保養 ›</button>`:`<p>尚未設定保養提醒。</p>`;
    const btn=$('[data-reminder-add]',$('#nextServiceCard'));if(btn)btn.onclick=()=>openEntry('maintenance',[btn.dataset.reminderAdd]);$('#recentList').innerHTML=records.slice(0,6).map(recordCard).join('');bindRecordCards($('#recentList'));
  }
  function recordCard(r){const meta=recordMeta(r),title=r.kind==='fuel'?`${r.station||'加油'} ${r.grade||''}`.trim():r.title;return `<article class="record-card ${meta.type}" data-record-id="${safe(r.id)}"><div class="record-icon" role="img" aria-label="${safe(meta.label)}" title="${safe(meta.label)}">${meta.icon}</div><div class="record-body"><strong>${safe(title)}</strong><small>${safe(r.date)} · ${money(r.mileage)} km · ${safe(r.kind==='fuel'?(r.fullTank?'滿油':'部分加油'):(r.type||'保養'))}</small>${r.syncState==='pending'?'<div class="sync-label">等待同步</div>':''}</div><div class="record-amount">$${money(r.amount)}</div></article>`}
  function recordMeta(r){if(r.kind==='fuel')return{type:'fuel',icon:'油',label:'加油'};const label=r.type||'保養';return({'保養':{type:'maintenance',icon:'保',label},'維修':{type:'repair',icon:'修',label},'改裝':{type:'modification',icon:'改',label},'購車成本':{type:'purchase',icon:'車',label}})[label]||{type:'maintenance',icon:'保',label}}
  function recordType(r){return recordMeta(r).type}
  function bindRecordCards(root){$$('[data-record-id]',root).forEach(c=>c.onclick=()=>showDetail(c.dataset.recordId))}
  function filteredRecords(){let arr=activeRecords().filter(r=>{const type=recordType(r);if(state.recordKind!=='all'&&type!==state.recordKind&&!(state.recordKind==='maintenance'&&type==='maintenance'))return false;if(state.recordYear!=='all'&&!r.date?.startsWith(state.recordYear))return false;if(!state.search)return true;return [r.date,r.mileage,r.title,r.type,r.store,r.note,r.station,r.grade,r.amount].join(' ').toLowerCase().includes(state.search)});return arr.sort(state.recordSort==='asc'?sortAsc:sortDesc)}
  function renderRecords(){
    const all=activeRecords(),years=[...new Set(all.map(r=>r.date?.slice(0,4)).filter(Boolean))].sort().reverse(),sel=state.recordYear;$('#recordYear').innerHTML='<option value="all">全部年份</option>'+years.map(y=>`<option value="${y}">${y} 年</option>`).join('');$('#recordYear').value=years.includes(sel)?sel:'all';state.recordYear=$('#recordYear').value;
    const arr=filteredRecords();$('#recordCount').textContent=arr.length;const groups=new Map();arr.forEach(r=>{const ym=r.date?.slice(0,7)||'未知';if(!groups.has(ym))groups.set(ym,[]);groups.get(ym).push(r)});let lastYear='';let html='';groups.forEach((items,ym)=>{const [year,month]=ym.split('-');if(year!==lastYear){html+=`<h3 class="year-heading">${safe(year)} 年</h3>`;lastYear=year}html+=`<div class="month-heading">${Number(month)||'—'} 月 · ${items.length} 筆</div>${items.map(recordCard).join('')}`});$('#recordsList').innerHTML=html||'<div class="empty-state">沒有符合條件的紀錄</div>';bindRecordCards($('#recordsList'));
  }
  function computeReminders(){const mileage=currentMileage(),maint=activeRecords().filter(r=>r.kind==='maintenance');return (state.data.reminderSettings||[]).filter(x=>x.enabled).map(s=>{let re;try{re=new RegExp(s.pattern||s.item)}catch(_){re=new RegExp(s.item)}const hits=maint.filter(r=>re.test(r.title||'')).sort(sortDesc),last=hits[0],nextKm=last&&s.intervalKm?Number(last.mileage)+Number(s.intervalKm):null,kmLeft=nextKm==null?null:nextKm-mileage;let status='正常';if(!last)status='無歷史紀錄';else if(kmLeft!=null&&kmLeft<=0)status='已到期';else if(kmLeft!=null&&kmLeft<=Number(s.warningKm||0))status='即將到期';const progress=last&&s.intervalKm?((mileage-Number(last.mileage))/Number(s.intervalKm))*100:0;return{...s,last,nextKm,kmLeft,status,progress}}).sort((a,b)=>rank(a.status)-rank(b.status)||(a.kmLeft??1e12)-(b.kmLeft??1e12))}
  function renderReminders(){const reminders=computeReminders(),due=reminders.filter(x=>x.status==='已到期').length,soon=reminders.filter(x=>x.status==='即將到期').length,normal=reminders.length-due-soon;$('#reminderSummary').innerHTML=`<article class="due"><strong>${due}</strong><small>已逾期</small></article><article class="soon"><strong>${soon}</strong><small>即將到期</small></article><article><strong>${normal}</strong><small>正常</small></article>`;$('#reminderBadgeTop').textContent=due+soon;$('#navReminderBadge').hidden=!(due+soon);$('#reminderList').innerHTML=reminders.map(r=>`<article class="reminder-card ${r.status==='已到期'?'due':r.status==='即將到期'?'soon':''}"><header><strong>${safe(r.item)}</strong><span style="--status:${r.status==='已到期'?'var(--red)':r.status==='即將到期'?'var(--amber)':'var(--ice)'}">${r.status}</span></header><p>上次：${r.last?`${safe(r.last.date)} · ${money(r.last.mileage)} km`:'尚無歷史紀錄'}<br>${r.nextKm?`下次建議：${money(r.nextKm)} km`:'請設定或建立首次紀錄'}</p><button class="outline-button" data-reminder-add="${safe(r.item)}">新增保養</button></article>`).join('')||'<div class="empty-state">尚未啟用提醒項目</div>';$$('[data-reminder-add]',$('#reminderList')).forEach(b=>b.onclick=()=>openEntry('maintenance',[b.dataset.reminderAdd]))}
  function statsRecords(){const p=$('#statsPeriod')?.value||'year',now=new Date(),y=String(now.getFullYear()),m=now.toISOString().slice(0,7);return activeRecords().filter(r=>p==='all'||(p==='year'?r.date?.startsWith(y):r.date?.startsWith(m)))}
  function renderStats(){
    const records=statsRecords(),maint=records.filter(r=>r.kind==='maintenance'),fuel=records.filter(r=>r.kind==='fuel'),purchase=maint.filter(r=>r.type==='購車成本').reduce(sumAmount,0),running=records.filter(r=>r.type!=='購車成本').reduce(sumAmount,0),mileage=currentMileage();$('#costOverview').innerHTML=`<article><span>養車支出</span><strong>$${money(running)}</strong></article><article><span>購車成本</span><strong>$${money(purchase)}</strong></article><article><span>總投入</span><strong>$${money(running+purchase)}</strong></article><article><span>每公里養車</span><strong>$${mileage?dec(running/mileage,2):'—'}</strong></article>`;
    const by={};maint.filter(r=>r.type!=='購車成本').forEach(r=>by[r.type||'其他']=(by[r.type||'其他']||0)+Number(r.amount||0));by['加油']=fuel.reduce(sumAmount,0);const colors={'保養':'var(--amber)','維修':'var(--red)','改裝':'var(--silver)','加油':'var(--ice)','其他':'#a58cff'},max=Math.max(1,...Object.values(by));$('#categoryBars').innerHTML=Object.entries(by).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="bar-row"><span>${safe(k)}</span><div class="bar-track"><i style="width:${v/max*100}%;--bar:${colors[k]||'#a58cff'}"></i></div><strong>$${money(v)}</strong></div>`).join('')||'<div class="empty-state">此期間尚無支出</div>';
    const months=Array(12).fill(0);records.forEach(r=>{const mo=Number(r.date?.slice(5,7));if(mo)months[mo-1]+=Number(r.amount||0)});const mx=Math.max(1,...months);$('#monthlyChart').innerHTML=months.map((v,i)=>`<div class="month-bar" title="${i+1} 月 $${money(v)}" style="height:${Math.max(2,v/mx*100)}%"><span>${i+1}</span></div>`).join('');
    const intervals=fuel.filter(r=>r.economy>0),avg=weightedEconomy(intervals),best=Math.max(0,...intervals.map(r=>Number(r.economy)||0)),avgPrice=fuel.length?fuel.reduce((s,r)=>s+Number(r.unitPrice||0),0)/fuel.length:0,costKm=intervals.length?intervals.reduce((s,r)=>s+Number(r.costPerKm||0),0)/intervals.length:0;$('#fuelStats').innerHTML=[['平均油耗',avg,'km/L',1],['最佳油耗',best,'km/L',1],['每公里油費',costKm,'元/km',2],['平均每公升',avgPrice,'元/L',2]].map(([l,v,u,d])=>`<article><span>${l}</span><strong>${v?dec(v,d):'—'}</strong><small>${u}</small></article>`).join('');
    const freq={};activeRecords().filter(r=>r.kind==='maintenance').forEach(r=>(r.title||'').split('、').forEach(x=>{const n=x.trim();if(!n)return;freq[n]??={count:0,last:r};freq[n].count++;if(sortDesc(r,freq[n].last)<0)freq[n].last=r}));$('#itemFrequency').innerHTML=Object.entries(freq).sort((a,b)=>b[1].count-a[1].count).slice(0,8).map(([k,v])=>`<div class="frequency-row"><div><strong>${safe(k)}</strong><small>最近 ${money(v.last.mileage)} km</small></div><b>${v.count} 次</b></div>`).join('')||'<div class="empty-state">尚無保養資料</div>';
    const missingMileage=activeRecords().filter(r=>!Number(r.mileage)).length,missingTank=activeRecords().filter(r=>r.kind==='fuel'&&typeof r.fullTank!=='boolean').length,total=activeRecords().length,score=total?Math.round((1-(missingMileage+missingTank)/(total*2))*100):100;$('#qualityScore').textContent=score+'%';$('#qualityList').innerHTML=`<p>✓ 日期與金額格式可用</p><p class="${missingMileage?'warn':''}">${missingMileage?'△ '+missingMileage+' 筆紀錄沒有里程':'✓ 里程資料完整'}</p><p class="${missingTank?'warn':''}">${missingTank?'△ '+missingTank+' 筆加油未標示是否加滿':'✓ 加油狀態完整'}</p>`;
  }
  function renderItems(){renderItemPicker('')}
  function renderItemPicker(query){const items=(state.data.items||DEMO.items).filter(x=>!query||x.name.toLowerCase().includes(query));const common=items.filter(x=>x.common);$('#commonItems').innerHTML=common.map(itemButton).join('');const cats={};items.filter(x=>!x.common).forEach(x=>(cats[x.category]??=[]).push(x));$('#categorizedItems').innerHTML=Object.entries(cats).map(([cat,list])=>`<section class="category-block"><h4>${safe(cat)}</h4><div class="item-chips">${list.map(itemButton).join('')}</div></section>`).join('');$$('[data-item]').forEach(b=>b.onclick=()=>toggleItem(b.dataset.item));renderSelectedItems()}
  function itemButton(x){return `<button type="button" class="item-chip ${state.selectedItems.has(x.name)?'selected':''}" data-item="${safe(x.name)}">${safe(x.name)}</button>`}
  function toggleItem(item){state.selectedItems.has(item)?state.selectedItems.delete(item):state.selectedItems.add(item);renderItemPicker($('#itemSearch').value.trim().toLowerCase());saveDraft()}
  function renderSelectedItems(){$('#selectedItems').innerHTML=[...state.selectedItems].map(x=>`<span class="selected-token">${safe(x)} ×</span>`).join('')}
  function addCustomItem(){const name=prompt('請輸入新的保養或維修項目名稱：')?.trim();if(!name)return;if(!state.data.items.some(x=>x.name===name))state.data.items.push({name,category:MMBCUSheets.categorize(name),common:false,custom:true});state.selectedItems.add(name);renderItemPicker('');saveDraft()}
  function openEntry(kind,preselected=[]){state.entryKind=kind;state.selectedItems=new Set(preselected);$('#addChooser').close();$('#maintenanceFields').hidden=kind!=='maintenance';$('#fuelFields').hidden=kind!=='fuel';$('#formEyebrow').textContent=kind==='maintenance'?'MAINTENANCE':'FUEL LOG';$('#formTitle').textContent=kind==='maintenance'?'新增保養／維修':'新增加油';const mileage=currentMileage();$('[name="mileage"]').value=mileage||'';$('[name="fuelMileage"]').value=mileage||'';$('[name="station"]').value=state.data.preferences?.station||'中油';$('[name="grade"]').value=state.data.preferences?.grade||'95 無鉛汽油';renderItemPicker('');$('#entryDialog').showModal();const card=$('#entryDialog .dialog-card');card.scrollLeft=0;card.scrollTop=0}
  function closeEntry(){saveDraft();$('#entryDialog').close()}
  function formPayload(){const f=new FormData($('#entryForm')),suffix=crypto.randomUUID();if(state.entryKind==='maintenance')return{kind:'maintenance',id:'MNT-PWA-'+suffix,date:f.get('date'),mileage:Number(f.get('mileage')),items:[...state.selectedItems],title:[...state.selectedItems].join('、'),amount:Number(f.get('amount')),type:f.get('type'),store:f.get('store'),spec:f.get('spec'),note:f.get('note')};return{kind:'fuel',id:'FUL-PWA-'+suffix,date:f.get('fuelDate'),mileage:Number(f.get('fuelMileage')),liters:Number(f.get('liters')),amount:Number(f.get('fuelAmount')),fullTank:f.get('fullTank')==='on',station:f.get('station'),grade:f.get('grade'),title:`${f.get('station')} ${f.get('grade')}`,note:f.get('fuelNote'),additive:f.get('additive')==='on',additiveAmount:Number(f.get('additiveAmount')||0),additiveSpec:f.get('additiveSpec')}}
  async function saveEntry(e){e.preventDefault();const p=formPayload();if(!p.date||!p.mileage||!p.amount||(p.kind==='maintenance'&&!p.items.length)||(p.kind==='fuel'&&!p.liters)){toast('請完成所有必填欄位');return}const btn=$('#saveEntryButton');btn.disabled=true;btn.textContent='儲存中…';try{if(state.connected&&navigator.onLine){const result=p.kind==='maintenance'?await MMBCUSheets.createMaintenance(p):await MMBCUSheets.createFuel(p);state.data=result.data;state.data.live=true;await idbSet('kv','payload',state.data);setConnection('','已同步 · '+new Date().toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}));toast('紀錄已寫入 Google 試算表')}else{await enqueue(p);state.data.records.unshift({...p,syncState:'pending',unitPrice:p.kind==='fuel'?p.amount/p.liters:0});toast('已保存在手機，等待連線後同步')}resetForm();$('#entryDialog').close();renderAll()}catch(err){await enqueue(p);state.data.records.unshift({...p,syncState:'pending'});setConnection('error','同步失敗 · 已安全保存在手機');toast('已保存為等待同步，不會遺失')}finally{btn.disabled=false;btn.textContent='儲存紀錄'}}
  function resetForm(){$('#entryForm').reset();state.selectedItems.clear();setDefaults();$('#additiveFields').hidden=true;idbSet('kv','draft',null).catch(()=>{})}
  async function enqueue(payload){const job={queueId:payload.id,operation:'create',payload,createdAt:ts(),attempts:0};state.queue.push(job);await queuePut(job);renderQueueStatus()}
  async function syncQueue(){if(!state.connected||!navigator.onLine){toast('等待網路與 Google 帳號連線');return}state.queue=await queueAll();if(!state.queue.length){toast('沒有等待同步的資料');return}setConnection('pending',`正在同步 ${state.queue.length} 筆離線紀錄…`);try{state.data=await MMBCUSheets.loadAll()}catch(_){/* queue retry below still reports the actionable error */}for(const job of [...state.queue]){try{job.payload.kind==='maintenance'?await MMBCUSheets.createMaintenance(job.payload):await MMBCUSheets.createFuel(job.payload);await queueDelete(job.queueId)}catch(e){job.attempts++;job.lastError=e.message;await queuePut(job);setConnection('error','部分資料同步失敗，稍後可重試');break}}state.queue=await queueAll();if(!state.queue.length){await refresh();toast('離線紀錄已全部同步')}renderQueueStatus()}
  function renderQueueStatus(){$('#queueStatus').textContent=state.queue.length?`${state.queue.length} 筆資料等待同步`:'沒有等待同步的資料'}
  function saveDraft(){if(!db)return;const draft={kind:state.entryKind,items:[...state.selectedItems],updatedAt:ts()};idbSet('kv','draft',draft).catch(()=>{})}
  function savePreferences(){state.data.preferences={station:$('#defaultStation').value.trim()||'中油',grade:$('#defaultGrade').value.trim()||'95 無鉛汽油'};idbSet('kv','payload',state.data).catch(()=>{});toast('偏好已保存在此裝置')}
  function renderUnitPrice(){const l=Number($('[name="liters"]').value),a=Number($('[name="fuelAmount"]').value);$('#unitPricePreview').textContent='每公升單價：'+(l&&a?'$'+dec(a/l,2):'—')}
  function showDetail(id){const r=activeRecords().find(x=>String(x.id)===String(id));if(!r)return;const content=$('#detailContent'),isFuel=r.kind==='fuel';content.innerHTML=`<div class="dialog-handle"></div><div class="dialog-title"><div><p class="eyebrow">${isFuel?'FUEL LOG':'SERVICE LOG'}</p><h2>${safe(isFuel?`${r.station||'加油'} ${r.grade||''}`:r.title)}</h2></div><button class="close-button" data-detail-close>×</button></div><section class="detail-hero"><div class="amount">$${money(r.amount)}</div><small>${safe(r.date)} · ${money(r.mileage)} km</small></section><section class="detail-grid"><div><span>類型</span><strong>${safe(isFuel?(r.fullTank?'滿油':'部分加油'):(r.type||'保養'))}</strong></div><div><span>${isFuel?'公升數':'店家'}</span><strong>${safe(isFuel?`${dec(r.liters,2)} L`:(r.store||'未填'))}</strong></div><div><span>${isFuel?'每公升':'品牌／規格'}</span><strong>${safe(isFuel?`$${dec(r.unitPrice,2)}`:(r.spec||'未填'))}</strong></div><div><span>同步</span><strong>${r.syncState==='pending'?'等待同步':'已同步'}</strong></div></section><section class="settings-group"><h3>備註</h3><p>${safe(r.note||'尚未填寫')}</p></section><div class="detail-actions"><button class="outline-button" data-detail-close>返回</button><button class="outline-button" data-archive-record>封存</button></div>`;$$('[data-detail-close]',content).forEach(b=>b.onclick=()=>$('#detailDialog').close());$('[data-archive-record]',content).onclick=()=>archiveRecord(r);$('#detailDialog').showModal()}
  async function archiveRecord(r){if(!confirm(`確定封存「${r.title||'這筆紀錄'}」？封存後可再還原。`))return;try{if(state.connected&&r.syncState!=='pending')state.data=await MMBCUSheets.archive(r.kind,r.id,true);else r.archived=true;await idbSet('kv','payload',state.data);$('#detailDialog').close();renderAll();toast('紀錄已封存')}catch(e){toast(e.message)}}
  function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),3200)}
  function sortDesc(a,b){return String(b.date).localeCompare(String(a.date))||Number(b.mileage)-Number(a.mileage)}function sortAsc(a,b){return-sortDesc(a,b)}function rank(s){return({'已到期':0,'即將到期':1,'無歷史紀錄':2,'正常':3})[s]??9}function sumAmount(s,r){return s+Number(r.amount||0)}function weightedEconomy(rows){const d=rows.reduce((s,r)=>s+Number(r.distance||0),0),l=rows.reduce((s,r)=>s+(r.economy?Number(r.distance||0)/Number(r.economy):0),0);return l?d/l:0}
  boot();
})();
