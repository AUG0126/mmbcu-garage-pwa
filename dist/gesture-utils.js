(function(root){
  const RECORD_KINDS=['all','maintenance','repair','modification','fuel','expense'];
  function swipeIntent({startX=0,startY=0,endX=0,endY=0,duration=0}={}){
    const dx=endX-startX,dy=endY-startY,ax=Math.abs(dx),ay=Math.abs(dy),quick=duration>0&&duration<=250&&ax>=40;
    if(ax<64&&!quick)return null;
    if(ax<=ay*1.3)return null;
    return dx<0?'next':'previous';
  }
  function nextRecordKind(current,direction){
    const index=Math.max(0,RECORD_KINDS.indexOf(current)),step=direction==='next'?1:direction==='previous'?-1:0;
    return RECORD_KINDS[Math.max(0,Math.min(RECORD_KINDS.length-1,index+step))];
  }
  root.MMBCUGestures={RECORD_KINDS,swipeIntent,nextRecordKind};
})(typeof window!=='undefined'?window:globalThis);
