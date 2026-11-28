(function(){
  'use strict';
  const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const amountFormatter=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:0});
  const money=n=>amountFormatter.format(Number(n)||0);
  const dec=(n,d=1)=>Number.isFinite(Number(n))?Number(n).toFixed(d):'—';
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
  const ts=()=>new Date().toISOString();
  const safe=s=>String(s??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const iconSvg=name=>`<svg class="glyph" aria-hidden="true"><use href="#icon-${safe(name)}"></use></svg>`;
  const haptic=pattern=>{if(navigator.vibrate)navigator.vibrate(pattern||8)};
  const DEMO={
    records:[],
    items:['機油','齒輪油','空濾','火星塞','冷卻液','煞車油（前）','煞車油（後）','汽油精','燃燒室清洗','節流閥清洗','噴油嘴清洗','輪胎（前、後）','電瓶','傳動前後組整備'].map(name=>({name,category:MMBCUSheets.categorize(name),common:['機油','齒輪油','空濾','火星塞','冷卻液','煞車油（前）','煞車油（後）'].includes(name)})),
    reminderSettings:[
      {item:'機油',pattern:'機油',intervalKm:1000,warningKm:200,intervalMonths:0,warningDays:0,enabled:true},
      {item:'齒輪油',pattern:'齒輪油',intervalKm:2000,warningKm:300,intervalMonths:0,warningDays:0,enabled:true},
      {item:'空濾',pattern:'空濾',intervalKm:5000,warningKm:500,intervalMonths:0,warningDays:0,enabled:true},
      {item:'火星塞',pattern:'火星塞',intervalKm:5000,warningKm:500,intervalMonths:0,warningDays:0,enabled:true},
      {item:'冷卻液',pattern:'冷卻液|水箱水',intervalKm:10000,warningKm:800,intervalMonths:12,warningDays:30,enabled:true}
    ],dateReminders:[],preferences:{station:'中油',grade:'95 無鉛汽油'},syncedAt:null
  };
  const state={data:structuredClone(DEMO),connected:false,demo:true,view:'home',recordKind:'all',recordYear:'all',recordSort:'desc',search:'',entryKind:'maintenance',editingId:null,selectedItems:new Set(),pendingCommonItems:new Set(),pendingNewItems:new Set(),autoSyncing:false,lastAutoSyncAt:0,swipeConsumedUntil:0,queue:[],drafts:{},draftBaseline:null,activeDraftId:null};
  let db,installPrompt=null,recordSwipe=null;

  function openDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open('mmbcu-garage',1);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('kv'))d.createObjectStore('kv');if(!d.objectStoreNames.contains('queue'))d.createObjectStore('queue',{keyPath:'queueId'})};req.onsuccess=()=>{db=req.result;resolve(db)};req.onerror=()=>reject(req.error)})}
  function idbGet(store,key){return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
  function idbSet(store,key,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
  function queuePut(value){return new Promise((resolve,reject)=>{const tx=db.transaction('queue','readwrite');tx.objectStore('queue').put(value);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
  function queueDelete(id){return new Promise((resolve,reject)=>{const tx=db.transaction('queue','readwrite');tx.objectStore('queue').delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
  function queueAll(){return new Promise((resolve,reject)=>{const r=db.transaction('queue').objectStore('queue').getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}


  let vehiclePlate={number:'',visible:true};
  const validPlate=/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
  const plateStorageKey='mmbcu-garage.vehiclePlate';

  function isVehiclePlatePreference(value){
    return typeof value?.number === 'string' && value.number.length <= 12 &&
      (!value.number || validPlate.test(value.number)) && typeof value.visible === 'boolean';
  }

  function readLocalVehiclePlate(){
    try {
      return JSON.parse(localStorage.getItem(plateStorageKey));
    } catch {
      return null;
    }
  }

  function writeLocalVehiclePlate(preference){
    try {
      localStorage.setItem(plateStorageKey, JSON.stringify(preference));
      return true;
    } catch {
      return false;
    }
  }

  async function persistVehiclePlate(number, visible){
    const preference = {number, visible, updatedAt:Date.now()};
    const localSaved = writeLocalVehiclePlate(preference);
    const databaseSaved = db && await idbSet('kv','vehiclePlate',preference).then(() => true, () => false);
    if (!localSaved && !databaseSaved) return false;
    vehiclePlate = preference;
    return true;
  }

  async function loadVehiclePlate(){
    const local = readLocalVehiclePlate();
    const stored = db ? await idbGet('kv','vehiclePlate').catch(() => null) : null;
    if (isVehiclePlatePreference(local)) vehiclePlate = local;
    if (isVehiclePlatePreference(stored) &&
        (!isVehiclePlatePreference(local) || (stored.updatedAt || 0) > (local.updatedAt || 0))) {
      vehiclePlate = stored;
      writeLocalVehiclePlate(stored);
    }
    const number = new URLSearchParams(location.hash.slice(1)).get('plate')?.trim().toUpperCase();
    if (!number || number.length > 12 || !validPlate.test(number)) return;
    if (!await persistVehiclePlate(number, true)) return;
    const url = new URL(location.href);
    url.hash = '';
    history.replaceState(history.state,'',url);
  }

  function renderVehiclePlate(){
    const badge=$('#vehiclePlateBadge');
    badge.textContent=vehiclePlate.number;
    badge.hidden=!vehiclePlate.number||!vehiclePlate.visible;
  }

  async function saveVehiclePlate(event){
    event.preventDefault();
    const form=event.currentTarget;
    const button=$('button[type="submit"]',form),status=$('#vehiclePlateStatus');
    const number=$('#vehiclePlateNumber').value.trim().toUpperCase();
    if(number&&(number.length>12||!validPlate.test(number))){
      status.textContent='請輸入英文字母、數字與連字號，最多 12 個字元。';
      return;
    }
    const visible = $('#vehiclePlateVisible').checked;
    button.disabled=true;
    try{
      if (!await persistVehiclePlate(number, visible)) {
        status.textContent = '無法儲存到此裝置，請再試一次。';
        return;
      }
      $('#vehiclePlateNumber').value=number;
      renderVehiclePlate();
      status.textContent=number && visible ? '車牌已儲存於此裝置。' : '已儲存，首頁車牌已隱藏。';
    }catch(_){
      status.textContent='無法儲存車牌，請再試一次。';
    }finally{
      button.disabled=false;
    }
  }

  const prefStorageKey='mmbcu-garage.preferences';
  function normalizePreferences(value){
    return {
      station:String(value?.station||'').trim()||'中油',
      grade:String(value?.grade||'').trim()||'95 無鉛汽油'
    };
  }
  function readLocalPreferences(){
    try{const raw=JSON.parse(localStorage.getItem(prefStorageKey));return raw&&typeof raw==='object'?normalizePreferences(raw):null}catch{return null}
  }
  function writeLocalPreferences(preferences){
    try{localStorage.setItem(prefStorageKey,JSON.stringify(preferences));return true}catch{return false}
  }
  function withPreferences(payload){
    return {...payload,preferences:normalizePreferences(state.data?.preferences||readLocalPreferences()||payload?.preferences)};
  }
  async function loadPreferences(cached){
    const local=readLocalPreferences();
    const stored=db?await idbGet('kv','preferences').catch(()=>null):null;
    const resolved=stored&&typeof stored==='object'?normalizePreferences(stored):local||normalizePreferences(cached?.preferences);
    state.data.preferences=resolved;
    writeLocalPreferences(resolved);
  }

  async function boot(){
    setupInstallPrompt();bind();setDefaults();
    try{
      await openDb();
      const [cached,queue,draft]=await Promise.all([
        idbGet('kv','payload'),queueAll(),idbGet('kv','draft')
      ]);
      if(cached){state.data=cached;state.demo=!cached.live}
      await loadPreferences(cached);
      state.queue=queue;
      if (draft?.version === 2) {
        state.drafts = draft.entries;
      } else if (entryFieldIds[draft?.kind] && draft.items?.length) {
        state.drafts[draft.kind] = {items:draft.items};
      }
      for (const [kind, entry] of Object.entries(state.drafts)) {
        if (entry.id && (queue.some(job => job.payload?.id === entry.id) ||
          state.data.records.some(record => record.id === entry.id))) delete state.drafts[kind];
      }
    }catch(e){console.warn('Local cache unavailable',e)}
    await loadVehiclePlate();
    renderVehiclePlate();
    renderAll();
    if(state.data.live)setConnection('pending','已載入手機資料 · 準備自動同步');
    renderNetworkStatus();
    $('#startupSkeleton').hidden=true;
    $('.app-shell').inert=false;
    performance.mark('mmbcu-home-ready');
    performance.measure('mmbcu-startup',{start:0,end:'mmbcu-home-ready'});
    if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').then(registration=>registration.update()).catch(console.warn);
    window.addEventListener('online',()=>{
      renderNetworkStatus();
      if(state.connected)refresh({automatic:true});
      else attemptAutoSync('online');
    });
    window.addEventListener('offline',renderNetworkStatus);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-state.lastAutoSyncAt>60000){state.connected?refresh({automatic:true}):attemptAutoSync('resume')}});
    window.addEventListener('pageshow',event=>{if(event.persisted&&Date.now()-state.lastAutoSyncAt>60000){state.connected?refresh({automatic:true}):attemptAutoSync('resume')}});
    if(navigator.onLine&&state.data.live)setTimeout(()=>attemptAutoSync('open'),120);
  }
  function renderNetworkStatus(){
    const offline=!navigator.onLine;
    $('.app-shell').classList.toggle('is-offline',offline);
    $('#offlineNotice').textContent=offline?'目前離線。可查看此裝置上的紀錄，新增或修改會先儲存在此裝置。':'';
    for(const selector of ['#connectButton','#settingsConnectButton','#syncButton','#syncCenterConnectButton']){
      $(selector).disabled=offline;
    }
  }
  function bind(){
    $$('[data-nav]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.nav)));
    $$('#addChooser [data-open-form]').forEach(button => {
      const subtitle = $('small', button);
      subtitle.dataset.defaultText = subtitle.textContent;
    });
    $('#addButton').onclick = () => {
      renderDraftChoices();
      $('#addChooser').showModal();
    };
    $$('[data-open-form]').forEach(b=>b.onclick=()=>openEntry(b.dataset.openForm));
    $$('[data-close-entry]').forEach(button => button.onclick = closeEntry);
    $('#entryDialog').addEventListener('cancel', event => {
      event.preventDefault();
      closeEntry();
    });
    $('#entryForm').addEventListener('input', saveDraft);
    $('#entryForm').addEventListener('change', saveDraft);
    $('#discardDraftButton').onclick = () => {
      if ($('#keepDraftButton').hidden) setDraftDiscardConfirmation(true);
      else discardEntryDraft();
    };
    $('#keepDraftButton').onclick = () => setDraftDiscardConfirmation(false);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveDraft();
    });
    window.addEventListener('pagehide', saveDraft);
    $('#settingsButton').onclick=()=>{
      renderCommonSettings();
      renderQueueStatus();
      renderArchivedCount();
      $('#vehiclePlateNumber').value=vehiclePlate.number;
      $('#vehiclePlateVisible').checked=vehiclePlate.visible;
      $('#vehiclePlateStatus').textContent='請在平常開啟的 APP 裡設定車牌。';
      $('#settingsDialog').showModal();
    };$$('[data-close-settings]').forEach(b=>b.onclick=()=>$('#settingsDialog').close());
    $('#connectButton').onclick=()=>state.connected?refresh():connect();$('#settingsConnectButton').onclick=()=>state.connected?refresh():connect();$('#syncButton').onclick=refresh;$('#retryQueueButton').onclick=()=>syncQueue();
    $('#openSyncCenterButton').onclick=openSyncCenter;$$('[data-close-sync-center]').forEach(b=>b.onclick=closeSyncCenter);$('#syncCenterConnectButton').onclick=()=>state.connected?refresh():connect();
    $('#openArchivedButton').onclick=openArchivedDialog;$$('[data-close-archived]').forEach(b=>b.onclick=closeArchivedDialog);
    $('#installButton').onclick=installApp;$('#settingsInstallButton').onclick=installApp;
    $('#recordSearch').oninput=e=>{state.search=e.target.value.trim().toLowerCase();renderRecords()};
    $('#recordKinds').onclick=e=>{const b=e.target.closest('[data-kind]');if(!b)return;const from=MMBCUGestures.RECORD_KINDS.indexOf(state.recordKind),to=MMBCUGestures.RECORD_KINDS.indexOf(b.dataset.kind);switchRecordKind(b.dataset.kind,to>from?'next':to<from?'previous':'')};
    $('#recordYear').onchange=e=>{state.recordYear=e.target.value;renderRecords()};$('#recordSort').onchange=e=>{state.recordSort=e.target.value;renderRecords()};
    $('#statsPeriod').onchange=()=>{configureStatsControls(true);renderStats()};$('#statsYear').onchange=renderStats;$('#statsMonth').onchange=renderStats;$('#entryForm').addEventListener('submit',saveEntry);
    $$('[data-close-stats-breakdown]').forEach(b=>b.onclick=()=>$('#statsBreakdownDialog').close());
    $('#itemSearch').oninput=e=>renderItemPicker(e.target.value.trim().toLowerCase());
    $('#customItemButton').onclick=addCustomItem;$('#manageCommonItemsButton').onclick=openCommonItemsManager;$$('[data-close-common-items]').forEach(b=>b.onclick=closeCommonItemsManager);$('#commonItemSearch').oninput=renderCommonItemsManager;$('#addManagedItemButton').onclick=addManagedItem;$('#commonItemsForm').addEventListener('submit',saveCommonItems);$('#additiveToggle').onchange=e=>$('#additiveFields').hidden=!e.target.checked;
    $('[name="expenseCategory"]').onchange=toggleInsuranceFields;
    ['liters','fuelAmount'].forEach(n=>$(`[name="${n}"]`).addEventListener('input',()=>{renderUnitPrice();renderFuelEntryHint()}));['fuelDate','fuelMileage','fullTank'].forEach(n=>$(`[name="${n}"]`).addEventListener('input',renderFuelEntryHint));
    $('#detailDialog').addEventListener('click',e=>{if(e.target===$('#detailDialog'))$('#detailDialog').close()});
    $('#vehiclePlateForm').addEventListener('submit',saveVehiclePlate);
    $('#defaultStation').onchange=savePreferences;$('#defaultGrade').onchange=savePreferences;
    $('#manageRemindersButton').onclick=()=>openReminderSettings();
    $$('[data-close-reminder-settings]').forEach(button=>button.onclick=()=>{if(!$('#saveReminderSettingsButton').disabled)$('#reminderSettingsDialog').close()});
    $('#reminderSettingsDialog').addEventListener('cancel',event=>{if($('#saveReminderSettingsButton').disabled)event.preventDefault()});
    $('#reminderSettingItem').onchange=loadReminderSettingFields;
    ['#reminderIntervalKm','#reminderWarningKm','#reminderEnabled'].forEach(selector=>$(selector).addEventListener('input',previewReminderSetting));
    $('#reminderSettingsForm').addEventListener('submit',saveReminderSettings);
    setupRecordSwipe();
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
  function setDefaults(){const d=today();$('[name="date"]').value=d;$('[name="fuelDate"]').value=d;$('[name="expenseDate"]').value=d}
  function navigate(view){
    state.view=view;
    renderActiveView();
    $$('.screen').forEach(s=>s.classList.toggle('active',s.dataset.screen===view));
    $$('.nav-item').forEach(button=>{
      const active=button.dataset.nav===view;
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    });
    $('#mainContent').focus({preventScroll:true});
    scrollTo({top:0,behavior:'smooth'});
    if(view==='records')showRecordSwipeHint();
  }
  function setConnection(kind,text){const strip=$('#connectionStrip');strip.className=`connection-strip ${kind||''}`;strip.classList.toggle('settled',state.connected&&kind!=='error'&&kind!=='pending');$('#connectionText').textContent=text;$('#settingsConnection').textContent=text;const needsReconnect=kind==='attention';$('#connectButton').textContent=state.connected?'同步':needsReconnect?'重新連接':'連接';$('#settingsConnectButton').textContent=state.connected?'立即同步':needsReconnect?'重新連接 Google 帳號':'連接 Google 帳號';renderQueueStatus()}
  async function connect(){
    if(!MMBCUSheets.configured()){toast('OAuth 用戶端尚待建立；目前先驗證 PWA 介面與離線功能。');return}
    setConnection('pending','正在連接 Google 帳號…');
    try{await MMBCUSheets.authorize('');state.connected=true;await refresh();toast('Google 試算表已連接')}catch(e){setConnection('error',e.message);toast(e.message)}
  }
  async function attemptAutoSync(reason='open'){
    if(state.autoSyncing||state.connected||!navigator.onLine||!state.data.live||!MMBCUSheets.configured())return;
    state.autoSyncing=true;state.lastAutoSyncAt=Date.now();setConnection('pending',reason==='open'?'開啟 APP · 正在自動同步':'正在自動同步 Google 試算表…');
    try{await MMBCUSheets.authorize('');state.connected=true;await refresh({automatic:true})}catch(error){console.warn('Automatic sync needs confirmation',error);state.connected=false;setConnection('attention','已載入手機資料 · 請重新連接以更新')}finally{state.autoSyncing=false}
  }
  async function refresh({automatic=false}={}){
    if(!navigator.onLine)return;
    if(!state.connected){toast('目前使用快取／預覽資料');return}
    setConnection('pending','正在同步 Google 試算表…');
    try{state.queue=await queueAll();const payload=withPreferences(mergeQueuedChanges(await MMBCUSheets.loadAll(),state.queue));payload.live=true;state.data=payload;state.demo=false;state.lastAutoSyncAt=Date.now();await idbSet('kv','payload',payload);renderAll();if(state.queue.length)await syncQueue();else setConnection('','已同步 · '+new Date().toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}))}catch(e){if(automatic){state.connected=false;setConnection('attention','自動同步未完成 · 請重新連接')}else setConnection('error','同步失敗 · '+friendlyError(e));if(!automatic)toast('同步失敗，紀錄仍保存在手機','error')}
  }
  function renderActiveView(){
    switch(state.view){
      case 'records':renderRecords();break;
      case 'reminders':renderReminders();break;
      case 'stats':configureStatsControls(false);renderStats();break;
      default:renderHome();
    }
  }
  function renderAll(){
    renderActiveView();
    const needsAttention=[...computeReminders(),...computeDateReminders()]
      .some(reminder=>reminder.status==='已到期'||reminder.status==='即將到期');
    $('#navReminderBadge').hidden=!needsAttention;
    if($('#settingsDialog').open){renderCommonSettings();renderArchivedCount()}
    if($('#archivedDialog').open)renderArchivedList();
    renderQueueStatus();
    $('#defaultStation').value=state.data.preferences?.station||'中油';
    $('#defaultGrade').value=state.data.preferences?.grade||'95 無鉛汽油';
    if(state.demo)setConnection('pending','私人資料尚未連接 · 請連接你的 Google 帳號');
  }
  function activeRecords(){return state.data.records.filter(r=>!r.archived)}
  function archivedRecords(){return state.data.records.filter(r=>r.archived).sort(sortDesc)}
  function currentMileage(){return Math.max(0,...activeRecords().map(r=>Number(r.mileage)||0))}
  const serviceStatusLabels=Object.freeze({
    '正常':'READY',
    '即將到期':'SERVICE SOON',
    '已到期':'OVERDUE',
    '無歷史紀錄':'SETUP'
  });
  function renderHome(){
    const records=activeRecords().sort(sortDesc),mileage=currentMileage(),latest=records[0];$('#currentMileage').textContent=money(mileage);$('#latestUpdate').textContent='最後更新 '+(latest?.date||'—');
    const intervals=records.filter(r=>r.kind==='fuel'&&r.economy>0);const lastFuel=intervals[0];$('#metricEconomy').textContent=lastFuel?dec(lastFuel.economy,1):'—';$('#metricCostKm').textContent=lastFuel?dec(lastFuel.costPerKm,2):'—';
    const localToday=today(),ym=localToday.slice(0,7),y=localToday.slice(0,4);$('#metricMonth').textContent='$'+money(records.filter(r=>r.date?.startsWith(ym)&&r.type!=='購車成本').reduce((s,r)=>s+Number(r.amount||0),0));$('#metricYear').textContent='$'+money(records.filter(r=>r.date?.startsWith(y)&&r.type!=='購車成本').reduce((s,r)=>s+Number(r.amount||0),0));
    const reminders=computeReminders(),next=reminders[0],serviceClass=!next?.last?'setup':next?.status==='已到期'?'due':next?.status==='即將到期'?'soon':'ready';$('#nextServiceCard').className=`service-card ${serviceClass}`;$('#nextServiceCard').innerHTML=next?`<div class="service-top"><div><p class="eyebrow">NEXT SERVICE</p><h3>${iconSvg('service')}${safe(next.item)}</h3></div><span class="service-state" lang="en">${serviceStatusLabels[next.status]}</span></div><div class="service-distance"><small>${next.last?'DISTANCE TO SERVICE':'FIRST SERVICE LOG'}</small><strong>${!next.last?'尚未建立紀錄':next.status==='已到期'?'已超過 '+money(Math.abs(next.kmLeft||0))+' km':'剩餘約 '+money(Math.max(0,next.kmLeft||0))+' km'}</strong></div><div class="progress"><i style="width:${next.last?Math.min(100,Math.max(8,next.progress)):8}%"></i></div><button class="text-button" data-reminder-add="${safe(next.item)}">${next.last?'立即新增保養':'建立首次紀錄'} <b>›</b></button>`:`<div class="service-empty">${iconSvg('service')}<p>尚未設定保養提醒。</p></div>`;
    const btn=$('[data-reminder-add]',$('#nextServiceCard'));if(btn)btn.onclick=()=>openEntry('maintenance',[btn.dataset.reminderAdd]);$('#recentList').innerHTML=records.slice(0,6).map(recordCard).join('')||'<div class="empty-state">新增第一筆紀錄，開始追蹤車況。</div>';bindRecordCards($('#recentList'));
  }
  function recordCard(r){
    const meta=recordMeta(r),isExpense=r.kind==='expense',isFuel=r.kind==='fuel';
    const title=isFuel?`${r.station||'加油'} ${r.grade||''}`.trim():r.title;
    const detail=isExpense?r.date:`${r.date} · ${money(r.mileage)} km`;
    const tank=isFuel?`<span>${r.fullTank?'滿油':'部分加油'}</span>`:'';
    const sync=r.syncState==='pending'?'<span class="sync-label">等待同步</span>':'';
    return `<article class="record-card ${meta.type}" data-record-id="${safe(r.id)}">
      <div class="record-icon" role="img" aria-label="${safe(meta.label)}" title="${safe(meta.label)}">${iconSvg(meta.icon)}</div>
      <div class="record-body"><div class="record-title-line"><strong>${safe(title)}</strong><em>${safe(meta.label)}</em></div></div>
      <div class="record-amount"><span>NT$</span>${money(r.amount)}</div>
      <div class="record-meta"><small>${safe(detail)}</small>${tank}${sync}</div>
    </article>`;
  }
  function recordMeta(r){if(r.kind==='fuel')return{type:'fuel',icon:'fuel',label:'加油'};if(r.kind==='expense'){const icons={'保險':'shield','規費':'ticket','停車':'parking','清潔美容':'other','騎乘裝備':'helmet','道路救援':'repair','罰單／事故':'ticket','貸款費用':'wallet','其他':'other'},label=r.category||'其他支出';return{type:'expense',icon:icons[label]||'other',label}}const label=r.type||'保養';return({'保養':{type:'maintenance',icon:'service',label},'維修':{type:'repair',icon:'repair',label},'改裝':{type:'modification',icon:'mod',label},'購車成本':{type:'purchase',icon:'car',label}})[label]||{type:'maintenance',icon:'service',label}}
  function recordType(r){return recordMeta(r).type}
  function bindRecordCards(root){$$('[data-record-id]',root).forEach(c=>c.onclick=()=>{if(Date.now()<state.swipeConsumedUntil)return;showDetail(c.dataset.recordId)})}
  function filteredRecords(){let arr=activeRecords().filter(r=>{const type=recordType(r);if(state.recordKind!=='all'&&type!==state.recordKind&&!(state.recordKind==='maintenance'&&type==='maintenance'))return false;if(state.recordYear!=='all'&&!r.date?.startsWith(state.recordYear))return false;if(!state.search)return true;return [r.date,r.mileage,r.title,r.type,r.category,r.store,r.note,r.station,r.grade,r.insurer,r.policyNumber,r.amount].join(' ').toLowerCase().includes(state.search)});return arr.sort(state.recordSort==='asc'?sortAsc:sortDesc)}
  function renderRecords(){
    const all=activeRecords(),years=[...new Set(all.map(r=>r.date?.slice(0,4)).filter(Boolean))].sort().reverse(),sel=state.recordYear;$('#recordYear').innerHTML='<option value="all">全部年份</option>'+years.map(y=>`<option value="${y}">${y} 年</option>`).join('');$('#recordYear').value=years.includes(sel)?sel:'all';state.recordYear=$('#recordYear').value;
    const arr=filteredRecords();$('#recordCount').textContent=arr.length;const groups=new Map();arr.forEach(r=>{const ym=r.date?.slice(0,7)||'未知';if(!groups.has(ym))groups.set(ym,[]);groups.get(ym).push(r)});let lastYear='';let html='';groups.forEach((items,ym)=>{const [year,month]=ym.split('-');if(year!==lastYear){html+=`<h3 class="year-heading">${safe(year)} 年</h3>`;lastYear=year}html+=`<div class="month-heading">${Number(month)||'—'} 月 · ${items.length} 筆</div>${items.map(recordCard).join('')}`});$('#recordsList').innerHTML=html||'<div class="empty-state">沒有符合條件的紀錄</div>';bindRecordCards($('#recordsList'));
  }
  function switchRecordKind(kind,direction=''){
    if(!MMBCUGestures.RECORD_KINDS.includes(kind)||kind===state.recordKind)return;
    state.recordKind=kind;haptic(6);$$('#recordKinds .chip').forEach(chip=>{const active=chip.dataset.kind===kind;chip.classList.toggle('active',active);chip.setAttribute('aria-pressed',String(active))});renderRecords();const active=$(`#recordKinds [data-kind="${kind}"]`);active?.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'});const list=$('#recordsList');list.classList.remove('swipe-in-next','swipe-in-previous');void list.offsetWidth;if(direction)list.classList.add(direction==='next'?'swipe-in-next':'swipe-in-previous');
  }
  function setupRecordSwipe(){
    const viewport=$('#recordsViewport'),list=$('#recordsList');
    viewport.addEventListener('pointerdown',e=>{if(e.button!=null&&e.button!==0)return;recordSwipe={pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,endX:e.clientX,endY:e.clientY,startedAt:performance.now(),horizontal:false}});
    viewport.addEventListener('pointermove',e=>{if(!recordSwipe||e.pointerId!==recordSwipe.pointerId)return;recordSwipe.endX=e.clientX;recordSwipe.endY=e.clientY;const dx=e.clientX-recordSwipe.startX,dy=e.clientY-recordSwipe.startY,ax=Math.abs(dx),ay=Math.abs(dy);if(!recordSwipe.horizontal&&ay>12&&ay>ax){recordSwipe=null;list.classList.remove('swipe-dragging');list.style.transform='';return}if(ax>12&&ax>ay*1.3){recordSwipe.horizontal=true;e.preventDefault();list.classList.add('swipe-dragging');list.style.transform=`translateX(${Math.max(-42,Math.min(42,dx*.28))}px)`}}, {passive:false});
    const finish=(e,cancelled=false)=>{if(!recordSwipe||e.pointerId!==recordSwipe.pointerId)return;recordSwipe.endX=e.clientX;recordSwipe.endY=e.clientY;const gesture=recordSwipe;recordSwipe=null;list.classList.remove('swipe-dragging');list.style.transform='';if(cancelled||!gesture.horizontal)return;const intent=MMBCUGestures.swipeIntent({...gesture,duration:performance.now()-gesture.startedAt});if(!intent)return;const next=MMBCUGestures.nextRecordKind(state.recordKind,intent);state.swipeConsumedUntil=Date.now()+380;if(next!==state.recordKind)switchRecordKind(next,intent);else{haptic([4,28,4]);const edgeClass=intent==='next'?'swipe-edge-next':'swipe-edge-previous';list.classList.add(edgeClass);setTimeout(()=>list.classList.remove(edgeClass),220)}};
    viewport.addEventListener('pointerup',e=>finish(e));viewport.addEventListener('pointercancel',e=>finish(e,true));
  }
  function showRecordSwipeHint(){let shown=false;try{shown=localStorage.getItem('mmbcu-record-swipe-hint')==='1'}catch(_){}if(shown)return;const hint=$('#recordSwipeHint');hint.hidden=false;setTimeout(()=>{hint.hidden=true;try{localStorage.setItem('mmbcu-record-swipe-hint','1')}catch(_){}},2600)}
  function computeReminders(settings=state.data.reminderSettings||[]){const mileage=currentMileage(),maint=activeRecords().filter(r=>r.kind==='maintenance');return settings.filter(x=>x.enabled).map(s=>{let re;try{re=new RegExp(s.pattern||s.item)}catch(_){re=new RegExp(s.item)}const hits=maint.filter(r=>re.test(r.title||'')).sort(sortDesc),last=hits[0],nextKm=last&&s.intervalKm?Number(last.mileage)+Number(s.intervalKm):null,kmLeft=nextKm==null?null:nextKm-mileage;let status='正常';if(!last)status='無歷史紀錄';else if(kmLeft!=null&&kmLeft<=0)status='已到期';else if(kmLeft!=null&&kmLeft<=Number(s.warningKm||0))status='即將到期';const progress=last&&s.intervalKm?((mileage-Number(last.mileage))/Number(s.intervalKm))*100:0;return{...s,last,nextKm,kmLeft,status,progress}}).sort((a,b)=>rank(a.status)-rank(b.status)||(a.kmLeft??1e12)-(b.kmLeft??1e12))}
  function computeDateReminders(){const current=MMBCUReminders.latestInsuranceReminders(activeRecords(),state.data.dateReminders||[]),now=new Date(today()+'T00:00:00'),day=86400000;return current.filter(r=>r.dueDate).map(r=>{const daysLeft=Math.ceil((new Date(r.dueDate+'T00:00:00')-now)/day),status=daysLeft<0?'已到期':daysLeft<=Number(r.warningDays||30)?'即將到期':'正常';return{...r,daysLeft,status}}).sort((a,b)=>rank(a.status)-rank(b.status)||a.daysLeft-b.daysLeft)}
  function openItemHistory(item){
    state.recordKind='all';
    state.recordYear='all';
    state.search=String(item||'').trim().toLowerCase();
    $('#recordSearch').value=String(item||'').trim();
    $$('#recordKinds .chip').forEach(chip=>{const active=chip.dataset.kind==='all';chip.classList.toggle('active',active);chip.setAttribute('aria-pressed',String(active))});
    navigate('records');
  }
  function renderReminders(){
    const reminders=computeReminders(),dates=computeDateReminders(),all=[...reminders,...dates],due=all.filter(x=>x.status==='已到期').length,soon=all.filter(x=>x.status==='即將到期').length,normal=all.length-due-soon;
    $('#reminderSummary').innerHTML=`<article class="due"><strong>${due}</strong><small>已逾期</small></article><article class="soon"><strong>${soon}</strong><small>即將到期</small></article><article><strong>${normal}</strong><small>正常</small></article>`;
    $('#reminderBadgeTop').textContent=due+soon;$('#navReminderBadge').hidden=!(due+soon);
    const serviceHtml=reminders.map(r=>{const tone=r.status==='已到期'?'due':r.status==='即將到期'?'soon':'ready',progress=r.last?Math.min(100,Math.max(4,Number(r.progress)||0)):4,remaining=!r.last?'等待首次紀錄':r.kmLeft<=0?`超過 ${money(Math.abs(r.kmLeft||0))} km`:`剩餘 ${money(r.kmLeft)} km`;return `<article class="reminder-card service-reminder ${tone}"><header><div><small>SERVICE INTERVAL</small><strong>${safe(r.item)}</strong></div><span lang="en">${serviceStatusLabels[r.status]}</span></header><div class="service-reminder-readout"><strong>${remaining}</strong><small>${r.nextKm?`目標 ${money(r.nextKm)} km`:'尚未建立基準'}</small><small>${r.last?`上次 ${safe(r.last.date)} · ${money(r.last.mileage)} km`:'尚無保養紀錄'}</small></div><div class="reminder-gauge" role="progressbar" aria-label="${safe(r.item)}保養週期" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress)}"><i style="width:${progress}%"></i></div><div class="reminder-footer"><div class="reminder-card-actions"><button class="outline-button" data-reminder-edit="${safe(r.item)}">調整</button>${r.last?`<button class="outline-button" data-reminder-history="${safe(r.item)}">歷程</button>`:''}<button class="outline-button" data-reminder-add="${safe(r.item)}">新增保養</button></div></div></article>`}).join('');
    const dateHtml=dates.map(r=>`<article class="reminder-card date ${r.status==='已到期'?'due':r.status==='即將到期'?'soon':'ready'}"><header><div><small>DATE REMINDER</small><strong>${safe(r.title)}</strong></div><span lang="en">${serviceStatusLabels[r.status]}</span></header><div class="reminder-data"><p>到期日 ${safe(r.dueDate)}</p><b>${r.daysLeft<0?`已逾期 ${Math.abs(r.daysLeft)} 天`:`剩餘 ${r.daysLeft} 天`}</b></div>${r.expenseId?`<div class="reminder-footer"><div class="reminder-card-actions"><button class="outline-button" data-date-detail="${safe(r.expenseId)}">查看保單</button><button class="outline-button" data-date-repeat="${safe(r.expenseId)}">再次新增</button></div></div>`:''}</article>`).join('');
    $('#reminderList').innerHTML=`<h3 class="reminder-section-title">里程保養提醒</h3>${serviceHtml||'<div class="empty-state">尚未啟用保養提醒</div>'}<h3 class="reminder-section-title">日期型提醒</h3>${dateHtml||'<div class="empty-state">目前沒有日期提醒</div>'}`;
    $$('[data-reminder-add]',$('#reminderList')).forEach(b=>b.onclick=()=>openEntry('maintenance',[b.dataset.reminderAdd]));
    $$('[data-reminder-edit]',$('#reminderList')).forEach(b=>b.onclick=()=>openReminderSettings(b.dataset.reminderEdit));
    $$('[data-reminder-history]',$('#reminderList')).forEach(b=>b.onclick=()=>openItemHistory(b.dataset.reminderHistory));
    $$('[data-date-detail]',$('#reminderList')).forEach(b=>b.onclick=()=>showDetail(b.dataset.dateDetail));
    $$('[data-date-repeat]',$('#reminderList')).forEach(b=>b.onclick=()=>{const target=activeRecords().find(x=>String(x.id)===String(b.dataset.dateRepeat));if(target)repeatRecord(target);else toast('找不到原保單紀錄')});
  }
  function configureStatsControls(reset=false){
    const period=$('#statsPeriod')?.value||'year',current=today(),years=[...new Set(activeRecords().map(r=>String(r.date||'').slice(0,4)).filter(x=>/^\d{4}$/.test(x)))];if(!years.includes(current.slice(0,4)))years.push(current.slice(0,4));years.sort((a,b)=>b.localeCompare(a));const year=$('#statsYear'),previous=year.value;year.innerHTML=years.map(y=>`<option value="${y}">${y} 年</option>`).join('');year.value=!reset&&years.includes(previous)?previous:current.slice(0,4);if(reset||!$('#statsMonth').value)$('#statsMonth').value=current.slice(0,7);$('#statsYearControl').hidden=period!=='year';$('#statsMonthControl').hidden=period!=='month';$('#statsDateControls').hidden=period==='all'
  }
  function statsAnchorDate(){const period=$('#statsPeriod')?.value||'year';return period==='month'?`${$('#statsMonth').value||today().slice(0,7)}-01`:period==='year'?`${$('#statsYear').value||today().slice(0,4)}-01-01`:today()}
  function statsRecords(){return MMBCUAnalytics.filterRecords(activeRecords(),$('#statsPeriod')?.value||'year',statsAnchorDate())}
  function renderStats(){
    const period=$('#statsPeriod')?.value||'year',anchor=statsAnchorDate(),periodLabel=MMBCUAnalytics.periodLabel(period,anchor),records=statsRecords(),maint=records.filter(r=>r.kind==='maintenance'),fuel=records.filter(r=>r.kind==='fuel'),expenses=records.filter(r=>r.kind==='expense'),purchase=maint.filter(r=>r.type==='購車成本').reduce(sumAmount,0),running=records.filter(r=>r.type!=='購車成本').reduce(sumAmount,0),distance=MMBCUAnalytics.periodDistance(activeRecords(),records,period,anchor),perKm=distance?running/distance:null;$('#costOverview').innerHTML=`<article><span>實際養車支出</span><strong>$${money(running)}</strong></article><article><span>購車成本</span><strong>$${money(purchase)}</strong></article><article><span>完整投入金額</span><strong>$${money(running+purchase)}</strong></article><article><span>${period==='all'?'累計':'期間'}每公里養車</span><strong>${perKm==null?'—':'$'+dec(perKm,2)}</strong><small>${distance?`${period==='all'?'目前里程':'期間行駛'} ${money(distance)} km`:'里程資料不足'}</small></article>`;
    const comparison=MMBCUAnalytics.comparison(activeRecords(),period,anchor),comparisonBox=$('#periodComparison');if(comparison){const previousLabel=MMBCUAnalytics.periodLabel(period,comparison.previousAnchor),direction=comparison.difference>0?'增加':comparison.difference<0?'減少':'持平',tone=comparison.difference>0?'up':comparison.difference<0?'down':'same',percent=comparison.percent==null?(comparison.current===0?'兩期皆無支出':'上期無支出'):`${Math.abs(comparison.percent).toFixed(1)}%`;comparisonBox.hidden=false;comparisonBox.className=`comparison-card ${tone}`;comparisonBox.innerHTML=`<div><span>與${previousLabel}相比</span><strong>${direction}${comparison.difference?' $'+money(Math.abs(comparison.difference)):''}</strong></div><div><span>${previousLabel}</span><b>$${money(comparison.previous)}</b><small>${percent}</small></div>`}else comparisonBox.hidden=true;
    const by={};maint.filter(r=>r.type!=='購車成本').forEach(r=>by[r.type||'其他']=(by[r.type||'其他']||0)+Number(r.amount||0));by['加油']=fuel.reduce(sumAmount,0);expenses.forEach(r=>by[r.category||'其他']=(by[r.category||'其他']||0)+Number(r.amount||0));const colors={'保養':'var(--amber)','維修':'var(--red)','改裝':'var(--silver)','加油':'var(--ice)','保險':'#a58cff','規費':'#78d69f','停車':'#80b7ff'},max=Math.max(1,...Object.values(by));$('#categoryBars').innerHTML=Object.entries(by).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="bar-row"><span>${safe(k)}</span><div class="bar-track"><i style="width:${v/max*100}%;--bar:${colors[k]||'#a58cff'}"></i></div><strong>$${money(v)}</strong></div>`).join('')||'<div class="empty-state">此期間尚無支出</div>';
    const trend=MMBCUAnalytics.trendBuckets(records,period,anchor);
    const highest=Math.max(0,...trend.buckets.map(bucket=>bucket.amount));
    const magnitude=10**Math.floor(Math.log10(Math.max(1,highest/2)));
    const step=highest?Math.ceil(highest/2/magnitude)*magnitude:50;
    const maximum=step*2;
    $('#expenseTrendAxis').innerHTML=[maximum,step,0].map(value=>'<span>$'+money(value)+'</span>').join('');
    $('#expenseTrendTitle').textContent=trend.title;
    $('#expenseTrendHint').textContent=trend.hint;
    const chart=$('#monthlyChart'),readout=$('#expenseTrendReadout');
    readout.hidden=true;
    chart.innerHTML=`<div class="expense-chart-grid ${period==='year'?'year-chart':''}" style="--bar-count:${trend.buckets.length}">${trend.buckets.map((bucket,index)=>`<button type="button" class="month-bar" data-trend-index="${index}" aria-pressed="false" aria-label="${safe(bucket.detailLabel)}，支出 $${money(bucket.amount)}" title="${safe(bucket.detailLabel)} $${money(bucket.amount)}" style="--bar-fill:${Math.max(0,bucket.amount/maximum*100)}%"><span>${safe(bucket.label)}</span></button>`).join('')}</div>`;
    const bars=$$('[data-trend-index]',chart);
    bars.forEach((button,index)=>button.onclick=()=>{
      const bucket=trend.buckets[index];
      bars.forEach(bar=>{
        bar.classList.toggle('selected',bar===button);
        bar.setAttribute('aria-pressed',String(bar===button));
      });
      readout.innerHTML=`<span>${safe(bucket.detailLabel)}</span><strong>$${money(bucket.amount)}</strong>`;
      readout.hidden=false;
      showStatsBreakdown(bucket);
    });
    const guide=MMBCUFuel.guidance(activeRecords()),guideBox=$('#fuelGuidance');guideBox.className=`fuel-guidance ${guide.tone}`;guideBox.innerHTML=`<div><strong>${safe(guide.title)}</strong><p>${safe(guide.message)}</p></div><button type="button" class="outline-button" data-add-fuel>＋ 加油</button>`;$('[data-add-fuel]',guideBox).onclick=()=>openEntry('fuel');const intervals=fuel.filter(r=>r.economy>0),avg=weightedEconomy(intervals),best=Math.max(0,...intervals.map(r=>Number(r.economy)||0)),totalLiters=fuel.reduce((s,r)=>s+Number(r.liters||0),0),avgPrice=totalLiters?fuel.reduce((s,r)=>s+Number(r.amount||0),0)/totalLiters:0,costKm=intervals.length?intervals.reduce((s,r)=>s+Number(r.costPerKm||0),0)/intervals.length:0;$('#fuelStats').innerHTML=[['平均油耗',avg,'km/L',1],['最佳油耗',best,'km/L',1],['每公里油費',costKm,'元/km',2],['平均每公升',avgPrice,'元/L',2]].map(([l,v,u,d])=>`<article><span>${l}</span><strong>${v?dec(v,d):'—'}</strong><small>${u}</small></article>`).join('');
    renderFuelTrend(intervals);
    const freq={};maint.filter(r=>r.type!=='購車成本').forEach(r=>(r.title||'').split('、').forEach(x=>{const n=x.trim();if(!n)return;freq[n]??={count:0,last:r};freq[n].count++;if(sortDesc(r,freq[n].last)<0)freq[n].last=r}));$('#frequencyScope').textContent=`${periodLabel}・多項帳單不拆分金額`;$('#itemFrequency').innerHTML=Object.entries(freq).sort((a,b)=>b[1].count-a[1].count).slice(0,8).map(([k,v])=>`<div class="frequency-row"><div><strong>${safe(k)}</strong><small>最近 ${money(v.last.mileage)} km</small></div><b>${v.count} 次</b></div>`).join('')||'<div class="empty-state">此期間尚無保養資料</div>';
    const mileageRecords=records.filter(r=>r.kind!=='expense'&&r.type!=='購車成本'),missingMileage=mileageRecords.filter(r=>!Number(r.mileage)).length,missingTank=records.filter(r=>r.kind==='fuel'&&typeof r.fullTank!=='boolean').length,total=mileageRecords.length,score=total?Math.max(0,Math.round((1-(missingMileage+missingTank)/(total*2))*100)):100;$('#qualityScope').textContent=periodLabel;$('#qualityScore').textContent=score+'%';$('#qualityList').innerHTML=`<p>✓ 日期與金額格式可用</p><p class="${missingMileage?'warn':''}">${missingMileage?'△ '+missingMileage+' 筆紀錄沒有里程':'✓ 里程資料完整'}</p><p class="${missingTank?'warn':''}">${missingTank?'△ '+missingTank+' 筆加油未標示是否加滿':'✓ 加油狀態完整'}</p>`;
  }
  function renderFuelTrend(intervals){
    const chart=$('#fuelTrend');
    const recent=[...intervals].sort(sortDesc).slice(0,8).reverse();
    if(!recent.length){
      chart.innerHTML='<p class="fuel-trend-empty">累積有效滿油區間後，這裡會顯示油耗走勢。</p>';
      return;
    }
    const values=recent.map(record=>Number(record.economy));
    const lowest=Math.min(...values),highest=Math.max(...values);
    const step=Math.max(1,Math.ceil((highest-lowest)/2));
    const bottom=Math.max(0,Math.floor(lowest)-(highest===lowest?1:0));
    const top=Math.max(bottom+2*step,Math.ceil(highest));
    const middle=(top+bottom)/2;
    const points=values.map((value,index)=>({
      x:values.length===1?180:52+256*index/(values.length-1),
      y:72-60*(value-bottom)/(top-bottom)
    }));
    const latestIndex=recent.length-1;
    chart.innerHTML=`<div class="fuel-trend-heading"><h4>油耗走勢</h4><div class="fuel-trend-readout" role="status"></div></div>
      <div class="fuel-trend-interaction">
        <svg class="fuel-trend-plot" viewBox="0 0 320 84" role="img" aria-label="油耗走勢，單位 km/L">
          <path class="fuel-trend-grid" d="M52 12H308 M52 42H308 M52 72H308"/>
          ${[top,middle,bottom].map((value,index)=>`<text class="fuel-axis-label" x="2" y="${12+30*index}" dominant-baseline="middle">${value}</text>`).join('')}
          <polyline points="${points.map(({x,y})=>`${x},${y}`).join(' ')}"/>
          ${points.map(({x,y})=>`<circle class="fuel-trend-point" cx="${x}" cy="${y}" r="3.5"/>`).join('')}
        </svg>
        ${points.map(({x},index)=>{
          const left=index===0?42:(points[index-1].x+x)/2;
          const right=index===latestIndex?320:(x+points[index+1].x)/2;
          const label=`${recent[index].date}，${dec(values[index],1)} km/L`;
          return `<button type="button" class="fuel-trend-target" aria-label="${safe(label)}" aria-pressed="false" style="left:${left/3.2}%;width:${(right-left)/3.2}%"></button>`;
        }).join('')}
      </div>
      <div class="fuel-trend-dates"><span>${safe(recent[0].date)}</span><span>${recent.length>1?safe(recent.at(-1).date):'1 筆有效區間'}</span></div>`;
    const readout=$('.fuel-trend-readout',chart);
    const targets=$$('.fuel-trend-target',chart);
    const markers=$$('.fuel-trend-point',chart);
    function selectPoint(index){
      readout.innerHTML=`<span>${safe(recent[index].date)}</span><strong>${dec(values[index],1)} <small>km/L</small></strong>`;
      targets.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
      markers.forEach((point,i)=>point.classList.toggle('selected',i===index));
    }
    targets.forEach((button,index)=>button.onclick=()=>selectPoint(index));
    selectPoint(latestIndex);
  }
  function showStatsBreakdown(bucket){const rows=[...(bucket?.rows||[])].sort(sortDesc),dialog=$('#statsBreakdownDialog'),list=$('#statsBreakdownList');$('#statsBreakdownTitle').textContent=bucket?.detailLabel||'支出明細';$('#statsBreakdownSummary').innerHTML=`<span>實際養車支出</span><strong>$${money(bucket?.amount||0)}</strong><small>${rows.length} 筆・不含購車成本</small>`;list.innerHTML=rows.length?rows.map(recordCard).join(''):'<div class="empty-state">這個期間沒有支出紀錄</div>';$$('.record-card',list).forEach(card=>card.onclick=()=>{dialog.close();showDetail(card.dataset.recordId)});dialog.showModal()}
  function renderItemPicker(query){const items=[...(state.data.items||DEMO.items)];for(const name of state.selectedItems){if(!items.some(item=>item.name===name))items.push({name,category:MMBCUSheets.categorize(name),common:false})}const matches=items.filter(x=>!query||x.name.toLowerCase().includes(query));const common=matches.filter(x=>x.common);$('#commonItems').innerHTML=common.map(itemButton).join('');const cats={};matches.filter(x=>!x.common).forEach(x=>(cats[x.category]??=[]).push(x));$('#categorizedItems').innerHTML=Object.entries(cats).map(([cat,list])=>`<section class="category-block"><h4>${safe(cat)}</h4><div class="item-chips">${list.map(itemButton).join('')}</div></section>`).join('');$$('[data-item]').forEach(b=>b.onclick=()=>toggleItem(b.dataset.item));renderSelectedItems()}
  function itemButton(x){return `<button type="button" class="item-chip ${state.selectedItems.has(x.name)?'selected':''}" data-item="${safe(x.name)}">${safe(x.name)}</button>`}
  function toggleItem(item){state.selectedItems.has(item)?state.selectedItems.delete(item):state.selectedItems.add(item);renderItemPicker($('#itemSearch').value.trim().toLowerCase());saveDraft()}
  function renderSelectedItems(){$('#selectedItems').innerHTML=[...state.selectedItems].map(x=>`<span class="selected-token">${safe(x)} ×</span>`).join('')}
  function addCustomItem(){const name=prompt('請輸入新的保養或維修項目名稱：')?.trim();if(!name)return;if(!state.data.items.some(x=>x.name===name))state.data.items.push({name,category:MMBCUSheets.categorize(name),common:false,custom:true});state.selectedItems.add(name);renderItemPicker('');saveDraft()}
  function commonItems(){return(state.data.items||[]).filter(x=>x.common)}
  function renderCommonSettings(){const items=commonItems();$('#commonItemsCount').textContent=`${items.length}／8` ;$('#commonItemsPreview').innerHTML=items.length?items.map(x=>`<span>${safe(x.name)}</span>`).join(''):'<small>尚未選擇常用項目</small>'}
  function openCommonItemsManager(){state.pendingCommonItems=new Set(commonItems().map(x=>x.name));state.pendingNewItems=new Set();$('#commonItemSearch').value='';renderCommonItemsManager();$('#settingsDialog').close();$('#commonItemsDialog').showModal()}
  function closeCommonItemsManager(){$('#commonItemsDialog').close();$('#settingsDialog').showModal()}
  function renderCommonItemsManager(){const query=$('#commonItemSearch').value.trim().toLowerCase(),items=[...(state.data.items||[])].filter(x=>!query||x.name.toLowerCase().includes(query)).sort((a,b)=>Number(state.pendingCommonItems.has(b.name))-Number(state.pendingCommonItems.has(a.name))||a.category.localeCompare(b.category,'zh-Hant')||a.name.localeCompare(b.name,'zh-Hant'));$('#commonItemsSelectedCount').textContent=`已選 ${state.pendingCommonItems.size}／8`;$('#commonItemsManager').innerHTML=items.map(x=>`<label class="common-item-option"><input type="checkbox" data-common-item="${safe(x.name)}" ${state.pendingCommonItems.has(x.name)?'checked':''}><span><strong>${safe(x.name)}</strong><small>${safe(x.category)}</small></span></label>`).join('')||'<div class="empty-state">找不到項目</div>';$$('[data-common-item]',$('#commonItemsManager')).forEach(box=>box.onchange=()=>{if(box.checked&&state.pendingCommonItems.size>=8){box.checked=false;toast('常用項目最多 8 個');return}box.checked?state.pendingCommonItems.add(box.dataset.commonItem):state.pendingCommonItems.delete(box.dataset.commonItem);renderCommonItemsManager()})}
  function addManagedItem(){const name=prompt('請輸入新的保養或維修項目名稱：')?.trim();if(!name)return;let item=state.data.items.find(x=>x.name===name);if(!item){item={name,category:MMBCUSheets.categorize(name),common:false,custom:true};state.data.items.push(item);state.pendingNewItems.add(name)}if(state.pendingCommonItems.size<8)state.pendingCommonItems.add(name);else toast('已新增項目，但常用項目最多 8 個');$('#commonItemSearch').value='';renderCommonItemsManager()}
  async function saveCommonItems(e){e.preventDefault();if(!state.connected||!navigator.onLine){toast('請先連接 Google 帳號，才能儲存常用項目');return}const btn=$('#saveCommonItemsButton');btn.disabled=true;btn.textContent='儲存中…';try{const result=await MMBCUSheets.saveItemSettings([...state.pendingCommonItems],(state.data.items||[]).map(x=>x.name));state.data={...result.data,live:true,preferences:state.data.preferences};await idbSet('kv','payload',state.data);renderAll();$('#commonItemsDialog').close();toast('常用項目已同步到 Google 試算表')}catch(error){toast('儲存失敗：'+friendlyError(error))}finally{btn.disabled=false;btn.textContent='儲存常用項目'}}
  function configureEntry(kind,editing=false){$('#repeatEntryNotice').hidden=true;$('#additiveFields').hidden=true;state.entryKind=kind;$('#entryForm').dataset.kind=kind;$('#entryForm').dataset.mode=editing?'edit':'create';$('#maintenanceFields').hidden=kind!=='maintenance';$('#fuelFields').hidden=kind!=='fuel';$('#expenseFields').hidden=kind!=='expense';['date','mileage','amount'].forEach(name=>$(`[name="${name}"]`).required=kind==='maintenance');['fuelDate','fuelMileage','liters','fuelAmount'].forEach(name=>$(`[name="${name}"]`).required=kind==='fuel');['expenseDate','expenseCategory','expenseTitle','expenseAmount'].forEach(name=>$(`[name="${name}"]`).required=kind==='expense');const labels={maintenance:['MAINTENANCE',editing?'編輯／補充保養資料':'新增保養／維修'],fuel:['FUEL LOG',editing?'編輯／補充加油資料':'新增加油'],expense:['OTHER COST',editing?'編輯／補充其他支出':'新增其他支出']}[kind];$('#formEyebrow').textContent=labels[0];$('#formTitle').textContent=labels[1];$('#saveEntryButton').textContent=editing?'儲存修改':'儲存紀錄';const additiveRow=$('#additiveToggle').closest('.toggle-row');additiveRow.hidden=editing&&kind==='fuel';if(editing&&kind==='fuel'){$('#additiveToggle').checked=false;$('#additiveFields').hidden=true}toggleInsuranceFields();$$('.extra-fields',$('#entryDialog')).forEach(x=>x.open=editing)}
  function toggleInsuranceFields(){$('#insuranceFields').hidden=$('[name="expenseCategory"]').value!=='保險'}
  function showEntry(){
    state.draftBaseline = state.editingId ? null : JSON.stringify(entryDraftSnapshot());
    $('#entryDraftNotice').hidden = !state.activeDraftId;
    setDraftDiscardConfirmation(false);
    $('#entryDraftStatus').textContent = '草稿只保存在此裝置';
    $('#closeEntryFooter').textContent = state.activeDraftId ? '稍後繼續' : '取消';
    renderItemPicker('');$('#entryDialog').showModal();const card=$('#entryDialog .dialog-card');card.scrollLeft=0;card.scrollTop=0}
  function repeatEntryData(record){
    const common={kind:record.kind,date:today(),mileage:record.kind==='expense'?0:currentMileage(),note:''};
    if(record.kind==='maintenance')return{...common,items:[...(record.items?.length?record.items:String(record.title||'').split('、').map(x=>x.trim()).filter(Boolean))],type:record.type||'保養',amount:record.amount,store:record.store||'',spec:record.spec||''};
    if(record.kind==='fuel')return{...common,station:record.station||state.data.preferences?.station||'中油',grade:record.grade||state.data.preferences?.grade||'95 無鉛汽油',liters:'',amount:'',fullTank:false};
    return{...common,category:record.category||'其他',title:record.title||'',amount:record.amount,store:record.store||'',insurer:record.insurer||'',coverage:[...(record.coverage||[])],policyNumber:'',insuranceStart:'',insuranceEnd:'',reminderDays:record.reminderDays||30};
  }
  function repeatRecord(record){
    if (state.drafts[record.kind]) {
      $('#detailDialog').close();
      openEntry(record.kind);
      toast('已開啟同類型的草稿，可繼續填寫或捨棄');
      return;
    }
    editRecord(repeatEntryData(record),true);
    $('#formTitle').textContent={maintenance:'再次新增保養／維修',fuel:'再次新增加油',expense:'再次新增其他支出'}[record.kind];
    const notice=$('#repeatEntryNotice');
    let carried='項目・上次金額', required='本次金額';
    if(record.kind==='fuel'){
      carried=`${ $('[name="station"]').value }・${ $('[name="grade"]').value }`;
      required='公升數・金額・是否加滿';
    }else if(record.kind==='expense'){
      carried='支出名稱・上次金額';
      if(record.category==='保險')required='本次保費・保單號碼與期間';
    }
    notice.innerHTML=`<div><b>已帶入</b> ${safe(carried)}</div><div><b>請確認</b> ${safe(required)}</div>`;
    notice.hidden=false;
    $('#entryForm').dataset.mode='repeat';
    $('#saveEntryButton').textContent='儲存新紀錄';
  }
  function openEntry(kind,preselected=[]){const draft=state.drafts[kind];state.activeDraftId=null;state.editingId=null;$('#entryForm').reset();setDefaults();state.selectedItems=new Set(preselected);$('#addChooser').close();configureEntry(kind,false);const mileage=currentMileage();$('[name="mileage"]').value=mileage||'';$('[name="fuelMileage"]').value=mileage||'';$('[name="station"]').value=state.data.preferences?.station||'中油';$('[name="grade"]').value=state.data.preferences?.grade||'95 無鉛汽油';if(kind==='expense'){$('[name="expenseCategory"]').value='保險';$('[name="reminderDays"]').value='30';toggleInsuranceFields()}if (draft) restoreEntryDraft(kind, draft);
    if (kind === 'fuel') {
      renderUnitPrice();
      renderFuelEntryHint();
    }
    showEntry();
    if (draft && preselected.length) toast('已開啟同類型的草稿，可繼續填寫或捨棄');
  }
  function editRecord(r,asNew=false){state.activeDraftId=null;state.editingId=asNew?null:r.id;state.selectedItems=new Set(r.kind==='maintenance'?(r.items?.length?r.items:String(r.title||'').split('、').map(x=>x.trim()).filter(Boolean)):[]);$('#entryForm').reset();configureEntry(r.kind,!asNew);if(r.kind==='maintenance'){$('[name="date"]').value=r.date||'';$('[name="mileage"]').value=r.mileage||'';$('[name="amount"]').value=r.amount??'';$('[name="type"]').value=r.type||'保養';$('[name="store"]').value=r.store||'';$('[name="spec"]').value=r.spec||'';$('[name="note"]').value=r.note||''}else if(r.kind==='fuel'){$('[name="fuelDate"]').value=r.date||'';$('[name="fuelMileage"]').value=r.mileage||'';$('[name="liters"]').value=r.liters||'';$('[name="fuelAmount"]').value=r.amount??'';$('[name="fullTank"]').checked=Boolean(r.fullTank);$('[name="station"]').value=r.station||'中油';$('[name="grade"]').value=r.grade||'95 無鉛汽油';$('[name="fuelNote"]').value=r.note||'';renderUnitPrice();renderFuelEntryHint()}else{$('[name="expenseDate"]').value=r.date||'';$('[name="expenseCategory"]').value=r.category||'其他';$('[name="expenseTitle"]').value=r.title||'';$('[name="expenseAmount"]').value=r.amount??'';$('[name="expenseStore"]').value=r.store||'';$('[name="expenseNote"]').value=r.note||'';$('[name="insurer"]').value=r.insurer||'';$('[name="policyNumber"]').value=r.policyNumber||'';$('[name="insuranceStart"]').value=r.insuranceStart||'';$('[name="insuranceEnd"]').value=r.insuranceEnd||'';$('[name="reminderDays"]').value=String(r.reminderDays||30);$$('[name="coverage"]').forEach(x=>x.checked=(r.coverage||[]).includes(x.value));toggleInsuranceFields()}$('#detailDialog').close();showEntry()}
  function closeEntry(){
    if ($('#saveEntryButton').disabled) return;
    saveDraft();
    $('#entryDialog').close();
  }
  function newEntryId(kind){
    const prefix = {maintenance:'MNT-PWA-', fuel:'FUL-PWA-', expense:'EXP-PWA-'};
    return prefix[kind] + crypto.randomUUID();
  }
  function formPayload(){const f=new FormData($('#entryForm')),id=state.editingId||state.activeDraftId||newEntryId(state.entryKind);if(state.entryKind==='maintenance')return{kind:'maintenance',id,date:f.get('date'),mileage:Number(f.get('mileage')),items:[...state.selectedItems],title:[...state.selectedItems].join('、'),amount:Number(f.get('amount')),type:f.get('type'),store:f.get('store'),spec:f.get('spec'),note:f.get('note')};if(state.entryKind==='fuel')return{kind:'fuel',id,date:f.get('fuelDate'),mileage:Number(f.get('fuelMileage')),liters:Number(f.get('liters')),amount:Number(f.get('fuelAmount')),fullTank:f.get('fullTank')==='on',station:f.get('station'),grade:f.get('grade'),title:`${f.get('station')} ${f.get('grade')}`,note:f.get('fuelNote'),additive:!state.editingId&&f.get('additive')==='on',additiveAmount:Number(f.get('additiveAmount')||0),additiveSpec:f.get('additiveSpec')};return{kind:'expense',id,date:f.get('expenseDate'),mileage:0,category:f.get('expenseCategory'),title:f.get('expenseTitle'),amount:Number(f.get('expenseAmount')),store:f.get('expenseStore'),note:f.get('expenseNote'),insurer:f.get('insurer'),policyNumber:f.get('policyNumber'),coverage:f.getAll('coverage'),insuranceStart:f.get('insuranceStart'),insuranceEnd:f.get('insuranceEnd'),reminderDays:Number(f.get('reminderDays')||30)}}
  function writeRecord(operation,p){if(operation==='archive')return MMBCUSheets.archive(p.kind,p.id,p.archived!==false).then(data=>({id:p.id,data}));const action=operation==='update'?'update':'create',name=p.kind==='maintenance'?'Maintenance':p.kind==='fuel'?'Fuel':'Expense';return MMBCUSheets[action+name](p)}
  function updateLocalRecord(payload,previous){const next={...previous,...payload,syncState:'pending'};if(payload.kind==='fuel'){next.unitPrice=payload.liters?payload.amount/payload.liters:0;next.distance=0;next.economy=0;next.costPerKm=0}const index=state.data.records.findIndex(r=>String(r.id)===String(payload.id));if(index>=0)state.data.records[index]=next;else state.data.records.unshift(next)}
  function mergeQueuedChanges(payload,queue=state.queue){const merged={...payload,records:[...(payload.records||[])]};for(const job of queue){const p=job.payload,index=merged.records.findIndex(r=>String(r.id)===String(p.id));if(job.operation==='archive'){if(index>=0)merged.records[index]={...merged.records[index],archived:Boolean(p.archived),syncState:'pending'};continue}const previous=index>=0?merged.records[index]:undefined,next={...previous,...p,syncState:'pending'};if(p.kind==='fuel'){next.unitPrice=p.liters?p.amount/p.liters:0;if(!previous){next.distance=0;next.economy=0;next.costPerKm=0}}if(index>=0)merged.records[index]=next;else merged.records.unshift(next)}return merged}
  function friendlyError(error){const message=String(error?.message||error||'未知錯誤');return message.length>72?message.slice(0,69)+'…':message}
  async function finishEntrySave(message, tone='success'){
    if (state.activeDraftId) {
      delete state.drafts[state.entryKind];
      try {
        await persistEntryDraft(state.entryKind, null);
      } catch (error) {
        console.warn('Could not remove saved draft', error);
      }
    }
    haptic([12,45,18]);
    resetForm();
    $('#entryDialog').close();
    renderAll();
    toast(message,tone);
  }
  async function saveEntry(e){e.preventDefault();const p=formPayload(),previous=state.editingId?activeRecords().find(r=>String(r.id)===String(state.editingId)):null,isEdit=Boolean(state.editingId),queued=previous&&state.queue.find(j=>String(j.payload?.id)===String(previous.id)),operation=isEdit?(queued?.operation||(previous?.syncState==='pending'?'create':'update')):'create',needsMileage=p.kind!=='expense';if(!p.date||(needsMileage&&!p.mileage)||!Number.isFinite(p.amount)||p.amount<0||(p.kind==='maintenance'&&!p.items.length)||(p.kind==='fuel'&&!p.liters)||(p.kind==='expense'&&(!p.category||!p.title))){toast('請完成所有必填欄位');return}const fuelValidation=MMBCUFuel.validateEntry(p,activeRecords(),state.editingId);if(!fuelValidation.ok){toast(fuelValidation.message);renderFuelEntryHint();return}const btn=$('#saveEntryButton');if(btn.disabled)return;btn.disabled=true;$('#entryForm').inert=true;btn.textContent='儲存中…';try{if(state.connected&&navigator.onLine){const result=await writeRecord(operation,p);if(queued){await queueDelete(queued.queueId);state.queue=state.queue.filter(j=>j.queueId!==queued.queueId)}state.data=withPreferences(result.data);state.data.live=true;await idbSet('kv','payload',state.data);setConnection('','已同步 · '+new Date().toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}));btn.textContent='✓ 儲存成功';await finishEntrySave(isEdit?'修改成功，已同步到 Google 試算表':'新增成功，已寫入 Google 試算表')}else{await enqueue(p,operation);updateLocalRecord(p,previous);await idbSet('kv','payload',state.data);btn.textContent='✓ 已保存在手機';await finishEntrySave(isEdit?'修改已保存在手機，連線後會自動同步':'紀錄已保存在手機，連線後會自動同步','pending')}}catch(err){try{await enqueue(p,operation);updateLocalRecord(p,previous);await idbSet('kv','payload',state.data);setConnection('error','同步失敗 · '+friendlyError(err));btn.textContent='✓ 已保存在手機';await finishEntrySave(`${isEdit?'修改':'紀錄'}已保存在手機，暫時無法同步：${friendlyError(err)}`,'error')}catch(localError){toast('儲存未完成，請保留表單並重試','error')}}finally{btn.disabled=false;$('#entryForm').inert=false;if($('#entryDialog').open)btn.textContent=state.editingId?'儲存修改':'儲存紀錄'}}
  function resetForm(){$('#entryForm').reset();state.editingId=null;state.selectedItems.clear();setDefaults();$('#additiveFields').hidden=true;$('#additiveToggle').closest('.toggle-row').hidden=false;$$('.extra-fields',$('#entryDialog')).forEach(x=>x.open=false);state.activeDraftId=null;state.draftBaseline=null}
  async function enqueue(payload,operation='create'){const queueId=operation==='update'?`UPDATE-${payload.id}`:operation==='archive'?`ARCHIVE-${payload.id}`:payload.id,existing=state.queue.findIndex(j=>j.queueId===queueId),job={queueId,operation,payload,createdAt:existing>=0?state.queue[existing].createdAt:ts(),attempts:0};if(existing>=0)state.queue[existing]=job;else state.queue.push(job);await queuePut(job);renderQueueStatus()}
  async function syncQueue(onlyId=null){if(!state.connected||!navigator.onLine){toast('請先連接網路與 Google 帳號');renderSyncCenter();return}state.queue=await queueAll();const order={create:0,update:1,archive:2};const targets=(onlyId?state.queue.filter(job=>job.queueId===onlyId):[...state.queue]).sort((a,b)=>(order[a.operation]??9)-(order[b.operation]??9));if(!targets.length){toast('沒有等待同步的資料');renderQueueStatus();return}setConnection('pending',`正在同步 ${targets.length} 筆離線紀錄…`);try{const remote=await MMBCUSheets.loadAll();state.data=withPreferences(mergeQueuedChanges(remote,state.queue));state.data.live=true;await idbSet('kv','payload',state.data)}catch(e){setConnection('error','無法讀取雲端資料 · '+friendlyError(e));toast('同步失敗，修改仍保存在手機','error');return}let success=0;for(const job of targets){try{await writeRecord(job.operation,job.payload);await queueDelete(job.queueId);success++}catch(e){job.attempts=Number(job.attempts||0)+1;job.lastError=friendlyError(e);job.lastAttemptAt=ts();await queuePut(job)}}state.queue=await queueAll();try{const fresh=await MMBCUSheets.loadAll();fresh.live=true;state.data=withPreferences(mergeQueuedChanges(fresh,state.queue))}catch(_){state.data=withPreferences(mergeQueuedChanges(state.data,state.queue))}await idbSet('kv','payload',state.data);const failed=state.queue.filter(job=>job.lastError);if(!state.queue.length)setConnection('','已同步 · '+new Date().toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}));else if(failed.length)setConnection('error',`${failed.length} 筆同步失敗 · 可在同步中心重試`);else setConnection('pending',`${state.queue.length} 筆等待同步`);renderAll();toast(success===targets.length?'同步完成':success?`${success} 筆成功，其餘仍安全保存在手機`:'同步未完成，資料仍安全保存在手機',success===targets.length?'success':'error')}
  function openReminderSettings(item=''){
    const settings=(state.data.reminderSettings||[]).filter(x=>x.intervalKm>0||x.intervalMonths>0),names=[...new Set(settings.map(x=>x.item))];
    if(!names.length){toast('目前沒有保養提醒設定，請先連接試算表並同步。');return}
    $('#reminderSettingItem').innerHTML=names.map(name=>{const setting=settings.find(x=>x.item===name);return `<option value="${safe(name)}">${safe(name)}${setting?(setting.enabled?'':'（已停用）'):'（新增提醒）'}</option>`}).join('');
    if(names.includes(item))$('#reminderSettingItem').value=item;
    loadReminderSettingFields();$('#reminderSettingsDialog').showModal();
  }
  function loadReminderSettingFields(){
    const setting=(state.data.reminderSettings||[]).find(x=>x.item===$('#reminderSettingItem').value);
    $('#reminderIntervalKm').value=setting?.intervalKm||'';$('#reminderWarningKm').value=setting?.warningKm??0;$('#reminderEnabled').checked=setting?setting.enabled:true;
    $('#reminderSettingMessage').textContent='設定需連接 Google 帳號後儲存到試算表。';previewReminderSetting();
  }
  function reminderSettingPayload(){return{item:$('#reminderSettingItem').value,intervalKm:Number($('#reminderIntervalKm').value),warningKm:Number($('#reminderWarningKm').value),enabled:$('#reminderEnabled').checked}}
  function previewReminderSetting(){
    const p=reminderSettingPayload(),box=$('#reminderSettingPreview');
    $('#reminderSettingMessage').textContent='調整後請按「儲存提醒設定」，需連接 Google 帳號與網路。';
    if(!p.enabled){box.textContent='儲存後停用這項提醒，可隨時重新啟用。';return}
    if(!Number.isSafeInteger(p.intervalKm)||p.intervalKm<=0||!Number.isSafeInteger(p.warningKm)||p.warningKm<0||p.warningKm>=p.intervalKm){box.textContent='請輸入保養間隔；提前提醒公里數須小於間隔。';return}
    const previous=(state.data.reminderSettings||[]).find(x=>x.item===p.item),pattern=previous?.pattern||p.item.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),r=computeReminders([{...p,pattern}])[0];
    box.textContent=r?.last?`上次 ${money(r.last.mileage)} km → 下次 ${money(r.nextKm)} km；${money(r.nextKm-p.warningKm)} km 開始提醒`:'尚無歷史紀錄。設定儲存後，新增首次保養即可建立提醒基準。';
  }
  async function saveReminderSettings(event){
    event.preventDefault();const p=reminderSettingPayload(),message=$('#reminderSettingMessage'),button=$('#saveReminderSettingsButton');
    if(button.disabled)return;
    if(!Number.isSafeInteger(p.intervalKm)||p.intervalKm<=0||!Number.isSafeInteger(p.warningKm)||p.warningKm<0||p.warningKm>=p.intervalKm){message.textContent='尚未儲存：請填入正整數間隔，提前提醒須小於間隔且不可為負數。';return}
    if(!state.connected||!navigator.onLine){message.textContent='尚未儲存：請先關閉此視窗並連接 Google 帳號與網路，再儲存設定。';return}
    button.disabled=true;button.textContent='儲存中…';$$('input,select,button[data-close-reminder-settings]',$('#reminderSettingsForm')).forEach(x=>x.disabled=true);
    try{
      const result=await MMBCUSheets.saveReminderSetting(p);state.data={...mergeQueuedChanges(result.data),live:true,preferences:state.data.preferences};
      await idbSet('kv','payload',state.data);renderAll();$('#reminderSettingsDialog').close();haptic();toast(p.enabled?'提醒設定已儲存並同步到試算表':'提醒已停用，設定與紀錄仍保留');
    }catch(error){message.textContent='儲存未完成，填寫內容仍保留：'+friendlyError(error)}
    finally{button.disabled=false;button.textContent='儲存提醒設定';$$('input,select,button[data-close-reminder-settings]',$('#reminderSettingsForm')).forEach(x=>x.disabled=false)}
  }
  function openSyncCenter(){$('#settingsDialog').close();renderSyncCenter();$('#syncCenterDialog').showModal()}
  function closeSyncCenter(){$('#syncCenterDialog').close();$('#settingsDialog').showModal()}
  function queueRecordTitle(job){const p=job.payload||{};return p.title||(p.kind==='fuel'?`${p.station||'加油'} ${p.grade||''}`:'未命名紀錄')}
  function syncTimeText(){const value=state.data.syncedAt||(state.lastAutoSyncAt?new Date(state.lastAutoSyncAt).toISOString():'');if(!value)return'尚未完成雲端同步';const date=new Date(value);return Number.isNaN(date.valueOf())?'最近同步時間未知':`最近同步：${date.toLocaleString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}`}
  function renderSyncCenter(){const total=activeRecords().length,pending=state.queue.length,failed=state.queue.filter(job=>job.lastError).length;$('#lastSyncStatus').textContent=syncTimeText();$('#syncSummary').innerHTML=`<article><strong>${total}</strong><small>手機紀錄</small></article><article><strong>${pending}</strong><small>等待同步</small></article><article class="${failed?'failed':''}"><strong>${failed}</strong><small>同步失敗</small></article>`;$('#syncQueueCount').textContent=`${pending} 筆`;$('#syncQueueList').innerHTML=pending?state.queue.map(job=>{const opLabel=job.operation==='archive'?(job.payload?.archived===false?'還原':'封存'):job.operation==='update'?'修改':'新增';return `<article class="sync-job ${job.lastError?'failed':''}"><div><strong>${safe(queueRecordTitle(job))}</strong><small>${safe(job.payload?.date||'日期未填')}・${opLabel}${job.attempts?`・已嘗試 ${job.attempts} 次`:''}</small>${job.lastError?`<p>${safe(job.lastError)}</p>`:''}</div><button type="button" class="outline-button" data-retry-job="${safe(job.queueId)}">重試</button></article>`}).join(''):'<div class="empty-state">所有資料都已處理完成</div>';$$('[data-retry-job]',$('#syncQueueList')).forEach(button=>button.onclick=()=>syncQueue(button.dataset.retryJob));$('#syncCenterConnectButton').textContent=state.connected?'立即同步':'連接 Google 帳號';$('#retryQueueButton').disabled=!pending}
  function renderQueueStatus(){
    const failed=state.queue.filter(job=>job.lastError).length;
    $('#queueStatus').textContent=state.queue.length
      ?`${state.queue.length} 筆等待${failed?`・${failed} 筆失敗`:''}`
      :'全部完成';
    $('#lastSyncStatus').textContent=syncTimeText();
    if($('#syncCenterDialog').open)renderSyncCenter();
  }
  const entryFieldIds = {
    maintenance:'#maintenanceFields', fuel:'#fuelFields', expense:'#expenseFields'
  };

  function entryDraftControls(kind){
    return $$('input[name], select[name], textarea[name]', $(entryFieldIds[kind]));
  }

  function entryDraftSnapshot(){
    const kind = state.entryKind;
    const fields = {};
    const checked = {};
    for (const control of entryDraftControls(kind)) {
      if (control.type === 'checkbox') {
        checked[control.name] ??= [];
        if (control.checked) checked[control.name].push(control.value);
      } else {
        fields[control.name] = control.value;
      }
    }
    return {fields, checked, items:[...state.selectedItems]};
  }

  function restoreEntryDraft(kind, draft){
    state.activeDraftId = draft.id || newEntryId(kind);
    state.selectedItems = new Set(draft.items);
    for (const control of entryDraftControls(kind)) {
      if (control.type === 'checkbox') {
        control.checked = (draft.checked?.[control.name] || []).includes(control.value);
      } else if (Object.hasOwn(draft.fields || {}, control.name)) {
        control.value = draft.fields[control.name];
      }
    }
    $('#additiveFields').hidden = !$('#additiveToggle').checked;
    toggleInsuranceFields();
    const fields = draft.fields || {};
    if (fields.store || fields.spec || fields.note || fields.fuelNote) {
      const extra = $('.extra-fields', $(entryFieldIds[kind]));
      if (extra) extra.open = true;
    }
  }

  function renderDraftChoices(){
    $$('#addChooser [data-open-form]').forEach(button => {
      const subtitle = $('small', button);
      subtitle.textContent = state.drafts[button.dataset.openForm]
        ? '有草稿 · 繼續填寫'
        : subtitle.dataset.defaultText;
    });
  }

  function persistEntryDraft(kind, draft){
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      const read = store.get('draft');
      read.onsuccess = () => {
        const saved = read.result;
        const entries = saved?.version === 2 ? saved.entries : {};
        if (entryFieldIds[saved?.kind] && saved.items?.length) {
          entries[saved.kind] = {items:saved.items};
        }
        if (draft) entries[kind] = draft;
        else delete entries[kind];
        store.put({version:2, entries}, 'draft');
      };
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  }

  function sameEntryDraft(draft, fingerprint){
    if (!draft) return false;
    const {fields, checked, items} = draft;
    return JSON.stringify({fields, checked, items}) === fingerprint;
  }

  function saveDraft(){
    if (!$('#entryDialog').open || state.editingId || $('#saveEntryButton').disabled) return;
    const snapshot = entryDraftSnapshot();
    const kind = state.entryKind;
    const fingerprint = JSON.stringify(snapshot);
    if (!state.activeDraftId && fingerprint === state.draftBaseline) return;
    if ($('#entryDraftStatus').textContent !== '草稿暫存失敗，請保留此頁' && sameEntryDraft(state.drafts[kind], fingerprint)) return;
    const id = state.activeDraftId || newEntryId(kind);
    state.activeDraftId = id;
    const draft = {...snapshot, id};
    state.drafts[kind] = draft;
    $('#entryDraftNotice').hidden = false;
    $('#closeEntryFooter').textContent = '稍後繼續';
    $('#entryDraftStatus').textContent = '草稿暫存中…';
    const failed = () => {
      if (state.drafts[kind] === draft) $('#entryDraftStatus').textContent = '草稿暫存失敗，請保留此頁';
    };
    if (!db) {
      failed();
      return;
    }
    persistEntryDraft(kind, draft).then(() => {
      if (state.drafts[kind] === draft && state.activeDraftId === id) {
        $('#entryDraftStatus').textContent = '草稿已保存在此裝置';
      }
    }, failed);
  }

  function setDraftDiscardConfirmation(confirming){
    $('#discardDraftButton').textContent = confirming ? '確認捨棄' : '捨棄草稿';
    $('#keepDraftButton').hidden = !confirming;
  }

  async function discardEntryDraft(){
    const kind = state.entryKind;
    const draft = state.drafts[kind];
    const form = $('#entryForm');
    const button = $('#saveEntryButton');
    form.inert = true;
    button.disabled = true;
    delete state.drafts[kind];
    try {
      if (db) await persistEntryDraft(kind, null);
      resetForm();
      $('#entryDialog').close();
      toast('已捨棄草稿');
    } catch (error) {
      if (draft) state.drafts[kind] = draft;
      toast('無法捨棄草稿，請再試一次','error');
    } finally {
      button.disabled = false;
      form.inert = false;
    }
  }
  function savePreferences(){const prefs=normalizePreferences({station:$('#defaultStation').value,grade:$('#defaultGrade').value});state.data.preferences=prefs;writeLocalPreferences(prefs);if(db){idbSet('kv','preferences',prefs).catch(()=>{});idbSet('kv','payload',state.data).catch(()=>{})}toast('偏好已保存在此裝置')}
  function renderUnitPrice(){const l=Number($('[name="liters"]').value),a=Number($('[name="fuelAmount"]').value);$('#unitPricePreview').textContent='每公升單價：'+(l&&a?'$'+dec(a/l,2):'—')}
  function renderFuelEntryHint(){const payload={kind:'fuel',date:$('[name="fuelDate"]').value,mileage:Number($('[name="fuelMileage"]').value||0),fullTank:$('[name="fullTank"]').checked},hint=MMBCUFuel.entryHint(payload,activeRecords(),state.editingId),box=$('#fuelEntryHint');box.className=`fuel-entry-hint ${hint.tone}`;box.textContent=hint.message}
  function showDetail(id){
    const r=activeRecords().find(x=>String(x.id)===String(id));if(!r)return;
    const content=$('#detailContent'),isFuel=r.kind==='fuel',isExpense=r.kind==='expense',eyebrow=isFuel?'FUEL LOG':isExpense?'OTHER COST':'SERVICE LOG',title=isFuel?`${r.station||'加油'} ${r.grade||''}`:r.title,subtitle=isExpense?r.date:`${r.date} · ${money(r.mileage)} km`,pending=r.syncState==='pending';
    let grid='';
    if(isFuel)grid=`<div><span>類型</span><strong>${r.fullTank?'滿油':'部分加油'}</strong></div><div><span>公升數</span><strong>${dec(r.liters,2)} L</strong></div><div><span>每公升</span><strong>$${dec(r.unitPrice,2)}</strong></div><div><span>區間油耗</span><strong>${r.economy?dec(r.economy,1)+' km/L':'尚未形成區間'}</strong></div>`;
    else if(isExpense)grid=`<div><span>類別</span><strong>${safe(r.category||'其他')}</strong></div><div><span>店家／收款單位</span><strong>${safe(r.store||'尚未填寫')}</strong></div><div><span>保險公司</span><strong>${safe(r.insurer||'不適用／未填')}</strong></div><div><span>到期日</span><strong>${safe(r.insuranceEnd||'不適用／未填')}</strong></div>`;
    else grid=`<div><span>類型</span><strong>${safe(r.type||'保養')}</strong></div><div><span>店家</span><strong>${safe(r.store||'尚未填寫')}</strong></div><div><span>品牌／規格</span><strong>${safe(r.spec||'尚未填寫')}</strong></div><div><span>狀態</span><strong>${safe(r.status||'已完成')}</strong></div>`;
    const insurance=isExpense&&r.category==='保險'?`<section class="settings-group detail-section"><h3>保險資料</h3><p>保單號碼：${safe(r.policyNumber||'尚未填寫')}<br>險種：${safe((r.coverage||[]).join('、')||'尚未填寫')}<br>期間：${safe(r.insuranceStart||'—')} ～ ${safe(r.insuranceEnd||'—')}<br>提前 ${money(r.reminderDays||30)} 天提醒</p></section>`:'';
    content.innerHTML=`<div class="dialog-handle"></div><div class="dialog-title"><div><p class="eyebrow">${eyebrow}</p><h2>${safe(title)}</h2></div><button class="close-button" data-detail-close aria-label="關閉">×</button></div><section class="detail-hero"><div class="detail-hero-top"><span>INVOICE TOTAL</span><b class="sync-pill ${pending?'pending':''}">${pending?'等待同步':'已同步'}</b></div><div class="amount"><small>NT$</small>${money(r.amount)}</div><p>${safe(subtitle)}</p></section><section class="detail-grid">${grid}</section>${insurance}<section class="settings-group detail-section note-section"><h3>備註</h3><p>${safe(r.note||'尚未填寫')}</p></section>${isFuel?'<p class="detail-hint">汽油精會建立為獨立保養紀錄，請由該筆紀錄補充品牌或金額。</p>':''}<div class="detail-actions"><button class="primary-button" data-repeat-record>再次新增</button><button class="outline-button" data-edit-record>編輯／補資料</button><button class="outline-button" data-detail-close>返回</button><button class="outline-button danger-outline" data-archive-record>封存</button></div>`;
    $$('[data-detail-close]',content).forEach(b=>b.onclick=()=>$('#detailDialog').close());$('[data-edit-record]',content).onclick=()=>editRecord(r);$('[data-repeat-record]',content).onclick=()=>repeatRecord(r);$('[data-archive-record]',content).onclick=()=>archiveRecord(r);$('#detailDialog').showModal();
  }
  function renderArchivedCount(){const el=$('#archivedCountBadge');if(el)el.textContent=`${archivedRecords().length} 筆`}
  function openArchivedDialog(){$('#settingsDialog').close();renderArchivedList();$('#archivedDialog').showModal()}
  function closeArchivedDialog(){$('#archivedDialog').close();renderArchivedCount();$('#settingsDialog').showModal()}
  function renderArchivedList(){
    const rows=archivedRecords(),box=$('#archivedList');
    if(!rows.length){box.innerHTML='<div class="empty-state">目前沒有已封存的紀錄</div>';return}
    box.innerHTML=rows.map(r=>{
      const meta=recordMeta(r),title=r.kind==='fuel'?`${r.station||'加油'} ${r.grade||''}`.trim():r.title,detail=r.kind==='expense'?r.date:`${r.date} · ${money(r.mileage)} km`;
      return `<article class="archived-item"><div><div class="record-title-line"><strong>${safe(title)}</strong><em>${safe(meta.label)}</em></div><small>${safe(detail)} · NT$${money(r.amount)}</small></div><button type="button" class="outline-button" data-restore-id="${safe(r.id)}">還原</button></article>`;
    }).join('');
    $$('[data-restore-id]',box).forEach(btn=>btn.onclick=()=>{const target=archivedRecords().find(x=>String(x.id)===String(btn.dataset.restoreId));if(target)setRecordArchived(target,false)});
  }
  async function setRecordArchived(r,archived){
    if(archived&&!confirm(`確定封存「${r.title||'這筆紀錄'}」？封存後可於設定中還原。`))return;
    const actionLabel=archived?'封存':'還原';
    const payload={id:r.id,kind:r.kind,title:r.title||(r.kind==='fuel'?`${r.station||'加油'} ${r.grade||''}`.trim():'紀錄'),date:r.date,mileage:r.mileage,amount:r.amount,archived};
    try{
      if(state.connected&&navigator.onLine&&r.syncState!=='pending'){
        const remote=await MMBCUSheets.archive(r.kind,r.id,archived);
        state.data=withPreferences(mergeQueuedChanges(remote,state.queue));
        state.data.live=true;
        await idbSet('kv','payload',state.data);
        if(archived)$('#detailDialog').close();
        renderAll();
        toast(archived?'紀錄已封存':'紀錄已還原','success');
        return;
      }
      await enqueue(payload,'archive');
      r.archived=archived;
      r.syncState='pending';
      await idbSet('kv','payload',state.data);
      if(archived)$('#detailDialog').close();
      renderAll();
      toast(`已在本機${actionLabel}，連線後會自動同步`,'pending');
    }catch(err){
      try{
        await enqueue(payload,'archive');
        r.archived=archived;
        r.syncState='pending';
        await idbSet('kv','payload',state.data);
        if(archived)$('#detailDialog').close();
        renderAll();
        toast(`已在本機${actionLabel}，暫時無法同步：${friendlyError(err)}`,'error');
      }catch(_){
        toast(`${actionLabel}失敗：${friendlyError(err)}`,'error');
      }
    }
  }
  async function archiveRecord(r){return setRecordArchived(r,true)}
  function toast(msg,tone='notice'){const t=$('#toast');t.dataset.tone=tone;$('#toastMessage').textContent=msg;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),3200)}
  function sortDesc(a,b){return String(b.date).localeCompare(String(a.date))||Number(b.mileage)-Number(a.mileage)}function sortAsc(a,b){return-sortDesc(a,b)}function rank(s){return({'已到期':0,'即將到期':1,'無歷史紀錄':2,'正常':3})[s]??9}function sumAmount(s,r){return s+Number(r.amount||0)}function weightedEconomy(rows){const d=rows.reduce((s,r)=>s+Number(r.distance||0),0),l=rows.reduce((s,r)=>s+(r.economy?Number(r.distance||0)/Number(r.economy):0),0);return l?d/l:0}
  boot();
})();
