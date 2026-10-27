(function(root){
  function anchorParts(anchorDate){
    const value=String(anchorDate||'').slice(0,10),match=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(match)return{year:Number(match[1]),month:Number(match[2]),day:Number(match[3])};
    const now=new Date();return{year:now.getFullYear(),month:now.getMonth()+1,day:now.getDate()};
  }
  function pad(value){return String(value).padStart(2,'0')}
  function periodPrefix(period,anchorDate){
    const {year,month}=anchorParts(anchorDate);
    return period==='month'?`${year}-${pad(month)}`:period==='year'?String(year):'';
  }
  function filterRecords(records,period,anchorDate){
    const prefix=periodPrefix(period,anchorDate);
    return (records||[]).filter(record=>period==='all'||String(record.date||'').startsWith(prefix));
  }
  function trendBuckets(records,period,anchorDate){
    const {year,month}=anchorParts(anchorDate),rows=(records||[]).filter(record=>record.type!=='購車成本');
    let buckets=[];
    if(period==='month'){
      const days=new Date(year,month,0).getDate(),ym=`${year}-${pad(month)}`;
      buckets=Array.from({length:days},(_,index)=>({key:`${ym}-${pad(index+1)}`,label:String(index+1),detailLabel:`${month} 月 ${index+1} 日`,rows:[]}));
      rows.forEach(record=>{const day=Number(String(record.date||'').slice(8,10));if(day>=1&&day<=days)buckets[day-1].rows.push(record)});
      return{title:'每日支出',hint:'不含購車成本・點選日期查看',buckets:buckets.map(withAmount)};
    }
    if(period==='year'){
      buckets=Array.from({length:12},(_,index)=>({key:`${year}-${pad(index+1)}`,label:String(index+1),detailLabel:`${year} 年 ${index+1} 月`,rows:[]}));
      rows.forEach(record=>{const mo=Number(String(record.date||'').slice(5,7));if(mo>=1&&mo<=12)buckets[mo-1].rows.push(record)});
      return{title:'每月支出',hint:'不含購車成本・點選月份查看',buckets:buckets.map(withAmount)};
    }
    const years=[...new Set(rows.map(record=>String(record.date||'').slice(0,4)).filter(value=>/^\d{4}$/.test(value)))].sort();
    if(!years.length)years.push(String(year));
    buckets=years.map(value=>({key:value,label:value,detailLabel:`${value} 年`,rows:rows.filter(record=>String(record.date||'').startsWith(value))}));
    return{title:'每年支出',hint:'不含購車成本・點選年份查看',buckets:buckets.map(withAmount)};
  }
  function withAmount(bucket){return{...bucket,amount:bucket.rows.reduce((sum,row)=>sum+Number(row.amount||0),0)}}
  function periodDistance(allRecords,periodRecords,period,anchorDate){
    const mileageRows=(allRecords||[]).filter(record=>record.kind!=='expense'&&Number(record.mileage)>0);
    if(period==='all')return mileageRows.length?Math.max(...mileageRows.map(record=>Number(record.mileage))):null;
    const scoped=(periodRecords||[]).filter(record=>record.kind!=='expense'&&Number(record.mileage)>0);
    if(!scoped.length)return null;
    const maximum=Math.max(...scoped.map(record=>Number(record.mileage))),minimum=Math.min(...scoped.map(record=>Number(record.mileage))),prefix=periodPrefix(period,anchorDate);
    const previous=mileageRows.filter(record=>String(record.date||'')<prefix).map(record=>Number(record.mileage));
    const baseline=previous.length?Math.max(...previous):null;
    if(baseline!=null&&maximum>baseline)return maximum-baseline;
    if(scoped.length>1&&maximum>minimum)return maximum-minimum;
    return null;
  }
  root.MMBCUAnalytics={filterRecords,trendBuckets,periodDistance,periodPrefix};
})(typeof window!=='undefined'?window:globalThis);
