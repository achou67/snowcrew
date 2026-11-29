export const mapBridge = String.raw`
if(native&&!window.syncNativeMap){
  const nativeMapButton=node('button','開啟原生地圖','soft');
  nativeMapButton.hidden=true;
  nativeMapButton.style.cssText='width:100%;margin:4px 0 8px';
  $('status').after(nativeMapButton);
  nativeMapButton.id='nativeMapButton';
  const sync=syncSkiView;
  syncSkiView=()=>{
    const guide=sync();
    nativeMapButton.hidden=guide||state?.resort!=='野澤溫泉';
    return guide;
  };
  function nativeMapSnapshot(){
    if(!session||state?.resort!=='野澤溫泉'||state.expires<=Date.now())return null;
    return {
      room:session.code, title:state.title, sample, offline,
      members:state.members.map(({id,name,pos})=>({id,name,pos:id===session.id?(latest||pos):pos,self:id===session.id})),
      meet:state.meet&&{id:state.meet.id,name:state.meet.name,lat:state.meet.lat,lon:state.meet.lon,time:state.meet.time},
    };
  }
  nativeMapButton.onclick=()=>{if($('settingsDialog').open)$('settingsDialog').close();const snapshot=nativeMapSnapshot();if(snapshot)void rpc('openNativeMap',snapshot).catch(error=>toast(error.message))};
  window.syncNativeMap=()=>window.ReactNativeWebView.postMessage(JSON.stringify({op:'syncNativeMap',data:nativeMapSnapshot()}));
  window.chooseNativeMeet=({room,lat,lon})=>{
    if(nativeMapSnapshot()?.room===room&&Number.isFinite(lat)&&Number.isFinite(lon))choose(point(lat,lon));
  };
  if(state&&tab==='map')syncSkiView();
}
true;
`;
