const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
const S={bright:6,speed:3,focus:25,brk:5,sound:true,clockLed:false,...store.get('nexa-settings',{})};
const UART='6e400001-b5a3-f393-e0a9-e50e24dcca9e',RXU='6e400002-b5a3-f393-e0a9-e50e24dcca9e',TXU='6e400003-b5a3-f393-e0a9-e50e24dcca9e';
const MSG={happy:'Happy to see you!',love:'Sending you a big hug.',sleepy:'Zzz… resting for a bit.',focus:'Shh… deep focus mode.',wow:'Wow, look at you go!'};
let dev=null,rx=null,tx=null,rxBuf='',q=Promise.resolve();

/* ---------- helpers ---------- */
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),2600)}
function beep(){if(!S.sound)return;try{const a=new(window.AudioContext||window.webkitAudioContext)(),o=a.createOscillator(),g=a.createGain();o.connect(g);g.connect(a.destination);o.frequency.value=880;g.gain.setValueAtTime(.15,a.currentTime);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+.6);o.start();o.stop(a.currentTime+.6)}catch{}if(navigator.vibrate)navigator.vibrate([200,100,200])}
const saveS=()=>store.set('nexa-settings',S);
const isOn=()=>!!(dev&&dev.gatt&&dev.gatt.connected&&rx);
function need(){if(!isOn()){toast('Connect your device first');return false}return true}
const pad=n=>String(n).padStart(2,'0');
const localISO=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,16);

/* ---------- navigation ---------- */
$$('.nav button').forEach(b=>b.onclick=()=>{$$('.view').forEach(v=>v.classList.toggle('active',v.id===b.dataset.view));$$('.nav button').forEach(x=>x.classList.toggle('active',x===b));scrollTo(0,0)});

/* ---------- bluetooth ---------- */
function send(s){
  if(!isOn())return;
  const b=new TextEncoder().encode(s.normalize('NFD').replace(/[^\x20-\x7e]/g,'')+'\n');
  for(let i=0;i<b.length;i+=20){const c=b.slice(i,i+20);q=q.then(()=>rx.writeValueWithoutResponse?rx.writeValueWithoutResponse(c):rx.writeValue(c)).catch(()=>{})}
}
function setDev(on,txt){
  $('#devTitle').textContent=on?'Connected':'Not connected';
  $('#devSub').textContent=on?((dev&&dev.name)||'NEXA')+' is ready.':(txt||'Connect your ESP32 to get started.');
  $('#devState').textContent=on?'Device online':'Waiting for connection';
  $('.dot').classList.toggle('on',on);
  $('#connectBtn').textContent=on?'Connected':'Connect device';
  $('#disBtn').style.visibility=on?'visible':'hidden';
}
async function connect(){
  if(isOn()){toast('Already connected');return}
  if(!navigator.bluetooth){toast('Use Chrome on Android for Bluetooth');return}
  try{
    dev=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'NEXA'}],optionalServices:[UART]});
    dev.addEventListener('gattserverdisconnected',onDisc);
    setDev(false,'Connecting…');
    const srv=await dev.gatt.connect(),svc=await srv.getPrimaryService(UART);
    rx=await svc.getCharacteristic(RXU);tx=await svc.getCharacteristic(TXU);
    await tx.startNotifications();tx.addEventListener('characteristicvaluechanged',onData);
    setDev(true);toast('Device connected');
    send('B:'+S.bright);send('S:'+S.speed);send('T:HELLO');mood(curMood);
  }catch(e){rx=tx=null;setDev(false);if(e.name!=='NotFoundError')toast('Could not connect. Try again.')}
}
function onDisc(){rx=tx=null;setDev(false);toast('Device disconnected')}
function onData(e){
  rxBuf+=new TextDecoder().decode(e.target.value);
  let i;while((i=rxBuf.indexOf('\n'))>=0){const c=rxBuf.slice(0,i).trim();rxBuf=rxBuf.slice(i+1);
    if(c==='BTN1')pToggle();
    else if(c==='BTN2'){mood('happy');toast('Dismissed from device')}}
}
$('#connectBtn').onclick=connect;
$('#disBtn').onclick=()=>{if(dev&&dev.gatt.connected)dev.gatt.disconnect()};

/* ---------- buddy ---------- */
let curMood='happy';
function mood(m){curMood=m;$$('.buddy').forEach(b=>b.dataset.mood=m);$$('.moods button').forEach(b=>b.classList.toggle('on',b.dataset.m===m));$('#buddyMsg').textContent=MSG[m];send('E:'+m)}
$$('.moods button').forEach(b=>b.onclick=()=>mood(b.dataset.m));

/* ---------- alerts log ---------- */
let log=store.get('nexa-log',[]);
function renderLog(){const l=$('#logList');l.innerHTML=log.length?'':'<li class="empty">No alerts yet.</li>';log.forEach(x=>{const li=document.createElement('li');li.innerHTML='<div class="txt"><span></span><small></small></div>';li.querySelector('span').textContent=x.m;li.querySelector('small').textContent=x.t;l.append(li)})}
function ping(m){
  toast(m);beep();
  log.unshift({m,t:new Date().toLocaleString([],{hour:'2-digit',minute:'2-digit',day:'numeric',month:'short'})});log=log.slice(0,15);store.set('nexa-log',log);renderLog();
  send('T:'+m);
  if('Notification' in window&&Notification.permission==='granted')try{new Notification('NEXA',{body:m})}catch{}
}

/* ---------- generic list ---------- */
function renderList(el,items,empty,fmt){
  el.innerHTML='';
  if(!items.length){el.innerHTML='<li class="empty">'+empty+'</li>';return}
  items.forEach((it,i)=>{
    const li=document.createElement('li'),[a,b,c]=fmt(it);
    li.innerHTML='<div class="txt"><span></span><small></small></div><div class="acts"><button data-a="led" title="Show on LED">LED</button><button data-a="del" title="Delete">✕</button></div>';
    li.querySelector('span').textContent=a;li.querySelector('small').textContent=b;if(c)li.classList.add(c);li.dataset.i=i;el.append(li);
  });
}
function listClicks(el,get,del,led){el.onclick=e=>{const b=e.target.closest('button');if(!b)return;const i=+b.closest('li').dataset.i;if(b.dataset.a==='del')del(i);else if(need())send('T:'+led(get()[i]))}}

/* ---------- notes ---------- */
let notes=store.get('nexa-notes',[]);
const renderNotes=()=>renderList($('#noteList'),notes,'No notes yet. Write your first one above.',n=>[n.t,n.d]);
$('#noteForm').onsubmit=e=>{e.preventDefault();const t=$('#noteIn').value.trim();if(!t)return;notes.unshift({t,d:new Date().toLocaleDateString([],{day:'numeric',month:'short'})});store.set('nexa-notes',notes);$('#noteIn').value='';renderNotes();toast('Note added')};
listClicks($('#noteList'),()=>notes,i=>{notes.splice(i,1);store.set('nexa-notes',notes);renderNotes()},n=>n.t);

/* ---------- reminders ---------- */
let reminders=store.get('nexa-rem',[]);
const renderRem=()=>renderList($('#remList'),reminders,'No reminders yet. Add one above.',r=>[r.t,new Date(r.at).toLocaleString([],{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+(r.done?' · done':''),r.done?'done':'']);
function setDefaultRemTime(){$('#remAt').value=localISO(new Date(Date.now()+5*6e4))}
$('#remForm').onsubmit=e=>{
  e.preventDefault();const t=$('#remIn').value.trim(),at=new Date($('#remAt').value).getTime();
  if(!t){toast('Write what to remind you about');return}
  if(!at||at<=Date.now()){toast('Pick a time in the future');return}
  reminders.push({t,at,done:false});reminders.sort((a,b)=>a.at-b.at);store.set('nexa-rem',reminders);
  $('#remIn').value='';setDefaultRemTime();renderRem();toast('Reminder set');
  if('Notification' in window&&Notification.permission==='default')Notification.requestPermission();
};
listClicks($('#remList'),()=>reminders,i=>{reminders.splice(i,1);store.set('nexa-rem',reminders);renderRem()},r=>r.t);
function checkRem(){const n=Date.now();let ch=false;reminders.forEach(r=>{if(!r.done&&r.at<=n){r.done=true;ch=true;ping(r.t)}});if(ch){store.set('nexa-rem',reminders);renderRem()}}

/* ---------- pomodoro ---------- */
let pMode='focus',left=S.focus*60,total=left,endAt=0,timer=null;
const fmt=s=>pad(Math.floor(s/60))+':'+pad(s%60);
function drawP(){$('#pTime').textContent=fmt(left);$('#pMode').textContent=pMode==='focus'?'Focus time':'Break time';$('#ring').style.strokeDashoffset=326.7*(1-left/total);$('#pStart').textContent=timer?'Pause':'Start'}
function pLeft(){left=Math.max(0,Math.round((endAt-Date.now())/1000));drawP();if(left<=0)pDone()}
function pDone(){clearInterval(timer);timer=null;const f=pMode==='focus';ping(f?'FOCUS DONE':'BREAK OVER');pMode=f?'break':'focus';total=left=(f?S.brk:S.focus)*60;mood(f?'love':'happy');drawP()}
function pToggle(){
  if(timer){clearInterval(timer);timer=null;mood('sleepy')}
  else{endAt=Date.now()+left*1000;timer=setInterval(pLeft,500);mood(pMode==='focus'?'focus':'happy');send('T:'+(pMode==='focus'?'FOCUS':'BREAK'))}
  drawP();
}
function pReset(skip){clearInterval(timer);timer=null;pMode=skip?(pMode==='focus'?'break':'focus'):'focus';total=left=(pMode==='focus'?S.focus:S.brk)*60;drawP();mood('happy')}
$('#pStart').onclick=pToggle;$('#pSkip').onclick=()=>pReset(true);$('#pReset').onclick=()=>pReset(false);

/* ---------- clock ---------- */
let lastMin=-1;
function tick(){
  const d=new Date();
  $('#clock').textContent=pad(d.getHours())+':'+pad(d.getMinutes());
  $('#date').textContent=d.toLocaleDateString([],{weekday:'long',day:'numeric',month:'short'});
  checkRem();
  if(d.getMinutes()!==lastMin){lastMin=d.getMinutes();if(S.clockLed&&!timer)send('T:'+pad(d.getHours())+':'+pad(d.getMinutes()))}
}

/* ---------- weather ---------- */
function wx(c){return c===0?['Clear sky','☀️']:c<3?['Partly cloudy','⛅']:c===3?['Cloudy','☁️']:c<50?['Foggy','🌫️']:c<68?['Rainy','🌧️']:c<78?['Snowy','❄️']:c<83?['Showers','🌦️']:['Thunderstorm','⛈️']}
$('#wxBtn').onclick=()=>{
  if(!navigator.geolocation){toast('Location is not supported');return}
  $('#wxDesc').textContent='Finding you…';
  navigator.geolocation.getCurrentPosition(async p=>{
    try{
      const r=await fetch('https://api.open-meteo.com/v1/forecast?latitude='+p.coords.latitude+'&longitude='+p.coords.longitude+'&current=temperature_2m,weather_code');
      const j=await r.json(),t=Math.round(j.current.temperature_2m),[d,i]=wx(j.current.weather_code);
      $('#wxTemp').textContent=t+'°C';$('#wxDesc').textContent=d;$('#wxIcon').textContent=i;$('#wxBtn').textContent='Refresh';
      send('T:'+t+'C '+d.toUpperCase());
    }catch{$('#wxDesc').textContent='Weather unavailable'}
  },()=>{$('#wxDesc').textContent='Location blocked';toast('Allow location to see weather')},{timeout:10000});
};

/* ---------- settings ---------- */
function bind(id,key,apply){
  const el=$(id),chk=el.type==='checkbox';
  if(chk)el.checked=S[key];else el.value=S[key];
  el.onchange=()=>{
    if(chk)S[key]=el.checked;
    else{const v=Math.min(+el.max,Math.max(+el.min,+el.value||+el.min));el.value=v;S[key]=v}
    saveS();apply&&apply();
  };
}
bind('#sBright','bright',()=>send('B:'+S.bright));
bind('#sSpeed','speed',()=>send('S:'+S.speed));
bind('#sFocus','focus',()=>{if(!timer)pReset(false)});
bind('#sBreak','brk',()=>{if(!timer)pReset(false)});
bind('#sSound','sound');
bind('#sClock','clockLed',()=>{if(S.clockLed)lastMin=-1});
$('#testBtn').onclick=()=>{const v=$('#testTxt').value.trim();if(!v){toast('Type a message first');return}if(need()){send('T:'+v);toast('Sent to LED')}};

/* ---------- init ---------- */
setDefaultRemTime();renderNotes();renderRem();renderLog();drawP();setDev(false);tick();
setInterval(tick,1000);
