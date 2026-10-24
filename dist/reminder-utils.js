(function(root){
  'use strict';

  const VOLUNTARY_COVERAGE=['第三人責任險','超額責任險','駕駛人傷害險'];

  function insuranceGroups(record){
    const coverage=new Set(Array.isArray(record?.coverage)?record.coverage:[]),groups=[];
    if(coverage.has('強制險'))groups.push('強制險');
    if(VOLUNTARY_COVERAGE.some(name=>coverage.has(name)))groups.push('任意險');
    if(coverage.has('竊盜險'))groups.push('竊盜險');
    return groups.length?groups:[record?.title||record?.insurer||'其他保險'];
  }

  function latestInsuranceReminders(records,explicitReminders=[]){
    const explicitByExpense=new Map((explicitReminders||[]).filter(x=>x&&x.enabled!==false&&!x.archived).map(x=>[String(x.expenseId),x]));
    const latestByGroup=new Map();
    (records||[]).filter(r=>r&&!r.archived&&r.kind==='expense'&&r.category==='保險'&&r.insuranceEnd).forEach(record=>{
      insuranceGroups(record).forEach(group=>{
        const current=latestByGroup.get(group);
        if(!current||String(record.insuranceEnd)>String(current.insuranceEnd))latestByGroup.set(group,record);
      });
    });
    return [...latestByGroup.entries()].map(([group,record])=>({
      ...(explicitByExpense.get(String(record.id))||{}),
      expenseId:record.id,
      group,
      title:`${group}到期`,
      dueDate:record.insuranceEnd,
      warningDays:Number(record.reminderDays||explicitByExpense.get(String(record.id))?.warningDays||30),
      note:record.note||explicitByExpense.get(String(record.id))?.note||''
    }));
  }

  root.MMBCUReminders={insuranceGroups,latestInsuranceReminders};
})(typeof window!=='undefined'?window:globalThis);
