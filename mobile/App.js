import React,{useEffect,useRef,useState} from 'react';
import {Linking,Modal,Share,StatusBar} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import {api,base,configure,get,put,points,deleteTrail,latestForSession} from './tracking';
import html from './screen.generated.json';
import NozawaMap from './NozawaMap';
import {mapBridge} from './map-bridge';

const keys=['session','snapshot','sharing','track','logs','pendingHide','pistes-v1-nozawa','pistes-v1-zao'];
export default function App(){
  const web=useRef(null);
  const [map,setMap]=useState(null);
  const mapOpen=map!==null;
  function emit(call,payload){
    const literal=JSON.stringify(payload??null).replace(/</g,'\\u003c');
    web.current?.injectJavaScript('window.'+call+'?.('+literal+');true;');
  }
  useEffect(()=>{const sub=Linking.addEventListener('url',({url})=>emit('acceptInvite',url));return ()=>sub.remove()},[]);
  useEffect(()=>{
    if(!mapOpen)return;
    const timer=setInterval(()=>emit('syncNativeMap'),3000);
    return ()=>clearInterval(timer);
  },[mapOpen]);
  async function message(e){
    let id;
    try{
      const msg=JSON.parse(e.nativeEvent.data);id=msg.id;const d=msg.data;let result=null;
      switch(msg.op){
        case 'openNativeMap':setMap(d);break;
        case 'syncNativeMap':setMap(previous=>previous&&d?.room===previous.room?d:null);return;
        case 'base':result=base;break;
        case 'initialURL':result=await Linking.getInitialURL();break;
        case 'get':if(keys.includes(d.k))result=get(d.k);break;
        case 'put':if(keys.includes(d.k))put(d.k,d.v);break;
        case 'api':if(!['create','join','state','share','hide','meet','cancel-meet','reply','position'].includes(d.op))throw Error('未知操作');result=await api(d.op,d.body,d.key);break;
        case 'configure':result=await configure(d);break;
        case 'points':result=points(String(d.id));break;
        case 'deleteTrail':deleteTrail(String(d.id));break;
        case 'skiWebsite':{
          const url={'野澤溫泉':'https://nozawaski.com/winter/course/map/','藏王溫泉':'https://zaomountainresort.com/gerende/'}[d.resort];
          if(url)await Linking.openURL(url);break;
        }
        case 'pisteData':{
          if(!String(d.url).startsWith('https://overpass-api.de/api/interpreter?data='))throw Error('圖資網址無效');
          const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),18000);
          try{const r=await fetch(d.url,{signal:abort.signal});if(!r.ok)throw Error('圖資下載失敗');result=await r.json()}finally{clearTimeout(timer)}
          break;
        }
        case 'latest':result=latestForSession();break;
        case 'invite':await Share.share({message:'加入我的雪團 '+String(d.text)});break;
        default:throw Error('未知操作');
      }
      emit('fromNative',{id,result});
    }catch(err){emit('fromNative',{id,error:err.message})}
  }
  function chooseMeet(lat,lon){
    if(!map)return;
    emit('chooseNativeMeet',{room:map.room,lat,lon});
    setMap(null);
  }
  return <SafeAreaProvider><SafeAreaView style={{flex:1,backgroundColor:'#f3f7fb'}}><StatusBar barStyle="dark-content"/><WebView ref={web} source={webSource} injectedJavaScript={mapBridge} originWhitelist={['*']} onShouldStartLoadWithRequest={r=>r.url==='about:blank'||r.url==='https://snowcrew.invalid/'} setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically={false} onMessage={message}/></SafeAreaView>
    <Modal visible={mapOpen} animationType="slide" onRequestClose={()=>setMap(null)}>
      {map&&<NozawaMap snapshot={map} onClose={()=>setMap(null)} onChooseMeet={chooseMeet}/>}
    </Modal>
  </SafeAreaProvider>;
}

const webSource={html,baseUrl:'https://snowcrew.invalid/'};

