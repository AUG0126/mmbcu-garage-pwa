(function(root){
  function fuelRows(records,excludeId){
    return (records||[]).filter(record=>record.kind==='fuel'&&String(record.id)!==String(excludeId||'')).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||Number(a.mileage||0)-Number(b.mileage||0));
  }
  function guidance(records){
    const rows=fuelRows(records),full=rows.filter(record=>record.fullTank),valid=rows.filter(record=>Number(record.economy)>0),lastFull=full.at(-1)||null;
    if(!rows.length)return{tone:'info',title:'尚無加油紀錄',message:'新增第一筆加油，並標示這次是否有加滿油箱。',fullCount:0,validCount:0,lastFull:null};
    if(!full.length)return{tone:'warn',title:'尚未建立滿油節點',message:'下一次加滿油箱時勾選「這次有加滿」，才能開始計算滿油法油耗。',fullCount:0,validCount:0,lastFull:null};
    if(full.length===1)return{tone:'pending',title:'還需要下一次滿油紀錄',message:`第一個滿油節點是 ${lastFull.date}・${format(lastFull.mileage)} km；下次加滿後即可算出第一段油耗。`,fullCount:1,validCount:0,lastFull};
    if(!valid.length)return{tone:'warn',title:'滿油區間尚無法計算',message:'請確認兩次滿油紀錄的里程有增加，且期間加油公升數大於 0。',fullCount:full.length,validCount:0,lastFull};
    return{tone:'ok',title:`已有 ${valid.length} 段有效油耗`,message:`最近滿油：${lastFull.date}・${format(lastFull.mileage)} km。`,fullCount:full.length,validCount:valid.length,lastFull};
  }
  function validateEntry(payload,records,excludeId){
    if(!payload||payload.kind!=='fuel')return{ok:true,message:''};
    const rows=fuelRows(records,excludeId),date=String(payload.date||''),mileage=Number(payload.mileage||0),previous=rows.filter(record=>String(record.date||'')<=date).at(-1),next=rows.find(record=>String(record.date||'')>date);
    if(previous&&mileage<Number(previous.mileage||0))return{ok:false,message:`里程不可低於前一筆 ${previous.date} 的 ${format(previous.mileage)} km`};
    if(next&&mileage>Number(next.mileage||0))return{ok:false,message:`里程不可高於下一筆 ${next.date} 的 ${format(next.mileage)} km`};
    return{ok:true,message:''};
  }
  function entryHint(payload,records,excludeId){
    const validation=validateEntry(payload,records,excludeId);
    if(!validation.ok)return{tone:'warn',message:validation.message};
    const rows=fuelRows(records,excludeId),lastFull=rows.filter(record=>record.fullTank&&String(record.date||'')<=String(payload?.date||'')).at(-1);
    if(payload?.fullTank&&lastFull&&Number(payload.mileage)>Number(lastFull.mileage))return{tone:'ok',message:`將完成自 ${lastFull.date}・${format(lastFull.mileage)} km 起的滿油區間。`};
    if(payload?.fullTank&&!lastFull)return{tone:'info',message:'這筆會建立第一個滿油節點；下次滿油後即可計算油耗。'};
    return{tone:'info',message:'本次油量會累積到下一個滿油節點，再一起計算區間油耗。'};
  }
  function format(value){return new Intl.NumberFormat('zh-TW',{maximumFractionDigits:0}).format(Number(value)||0)}
  root.MMBCUFuel={guidance,validateEntry,entryHint};
})(typeof window!=='undefined'?window:globalThis);
