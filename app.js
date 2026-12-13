// 1) ใส่ค่าจาก Firebase Console > Project settings > Your apps
// 2) เปิด Authentication > Sign-in method > Anonymous
// 3) สร้าง Realtime Database แล้วใส่ databaseURL
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getDatabase, ref, set, push, onValue, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const firebaseConfig = {
  apiKey: 'AIzaSyAhRg8b28qCGonu4mR9qvTSxSRET8dG3hA',
  authDomain: 'dd67-74dd9.firebaseapp.com',
  databaseURL: 'https://dd67-74dd9-default-rtdb.asia-southeast1.firebasedatabase.app/',
  projectId: 'dd67-74dd9',
  appId: '1:833967685470:web:649473e23c76716c6499cf'
};
const firebaseReady = Object.values(firebaseConfig).every(v => v && !String(v).includes('ใส่_'));
let db = null, currentCrop = null, deviceOnline = false, busy = false, lastHeartbeatAt = 0;

const crops = [
  {id:'strawberry',en:'Strawberry',name:'สตรอว์เบอร์รี',emoji:'🍓',bg:'#fbe4df',desc:'ดินโปร่ง ระบายน้ำดี',parts:[['ดินร่วน',40],['ปุ๋ยหมัก',25],['ขุยมะพร้าว',20],['เพอร์ไลต์/วัสดุโปร่ง',15]]},
  {id:'tomato',en:'Tomato',name:'มะเขือเทศ',emoji:'🍅',bg:'#fbe7d7',desc:'ดินร่วนซุย มีอินทรียวัตถุ',parts:[['ดินร่วน',45],['ปุ๋ยหมัก',30],['ขุยมะพร้าว',15],['วัสดุระบายน้ำ',10]]},
  {id:'lettuce',en:'Lettuce',name:'ผักสลัด',emoji:'🥬',bg:'#e5f0cf',desc:'ดินโปร่ง อุ้มน้ำพอเหมาะ',parts:[['ดินร่วน',40],['ปุ๋ยหมัก',25],['ขุยมะพร้าว',25],['วัสดุระบายน้ำ',10]]},
  {id:'melon',en:'Melon',name:'เมลอน',emoji:'🍈',bg:'#f5edc9',desc:'ดินร่วนซุย ระบายน้ำดี',parts:[['ดินร่วน',45],['ปุ๋ยหมัก',25],['ขุยมะพร้าว',15],['วัสดุโปร่ง',15]]},
  {id:'basil',en:'Sweet basil',name:'โหระพา',emoji:'🌿',bg:'#dcefe0',desc:'ดินร่วน มีอินทรียวัตถุ',parts:[['ดินร่วน',50],['ปุ๋ยหมัก',25],['ขุยมะพร้าว',15],['วัสดุระบายน้ำ',10]]},
  {id:'sunflower',en:'Sunflower',name:'ทานตะวัน',emoji:'🌻',bg:'#faedc6',desc:'ดินร่วนลึก ระบายน้ำดี',parts:[['ดินร่วน',50],['ปุ๋ยหมัก',25],['ขุยมะพร้าว',10],['วัสดุระบายน้ำ',15]]}
];
const $ = id => document.getElementById(id);
const showToast = message => { const el=$('toast'); el.textContent=message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),3000); };

function renderPlants(){
  $('plantGrid').innerHTML=crops.map(c=>`<article class="plant-card ${currentCrop?.id===c.id?'selected':''}" data-id="${c.id}"><div class="plant-main" style="background:${c.bg}"><div><span class="english">${c.en}</span><h3>${c.name}</h3></div><div class="plant-emoji">${c.emoji}</div></div><div class="plant-bottom"><span>สูตรดินแนะนำ</span><button type="button">ดูสูตรปลูก</button></div></article>`).join('');
  document.querySelectorAll('.plant-card').forEach(card=>card.addEventListener('click',()=>selectCrop(card.dataset.id)));
}
function selectCrop(id){
  currentCrop=crops.find(c=>c.id===id); renderPlants(); $('emptyRecipe').classList.add('hidden'); $('recipeContent').classList.remove('hidden');
  $('recipeLabel').textContent=currentCrop.name; $('selectedEmoji').textContent=currentCrop.emoji; $('selectedName').textContent=currentCrop.name; $('selectedDesc').textContent=currentCrop.desc; $('machineCrop').textContent=currentCrop.name;
  $('ingredientList').innerHTML=currentCrop.parts.map(([name,pct])=>`<div class="ingredient"><div><div class="ingredient-label"><span>${name}</span><b>${pct}%</b></div><div class="bar"><span style="width:${pct}%"></span></div></div></div>`).join('');
  $('startBtn').disabled=!db||!deviceOnline||busy; $('startBtn').textContent='⚡ เริ่มผสมดิน';
  showToast(`เลือกสูตร ${currentCrop.name} แล้ว`);
}
function setConnection(state,text){const el=$('connection');el.className='connection '+state;el.querySelector('span').textContent=text;}
function listenDevice(){
  onValue(ref(db,'device/status'),snap=>{
    const s=snap.val()||{}; lastHeartbeatAt=Number(s.heartbeatAt||0);
    deviceOnline=!!s.online && lastHeartbeatAt>0 && (Date.now()-lastHeartbeatAt)<30000;
    setConnection(deviceOnline?'online':'offline',deviceOnline?'ESP32 ออนไลน์':'ESP32 ออฟไลน์');
    $('deviceText').textContent=deviceOnline?'ESP32 พร้อมรับคำสั่ง':'ไม่พบการเชื่อมต่อ ESP32';
    $('startBtn').disabled=!currentCrop||!deviceOnline||busy;
    if(s.lastStatus==='completed'){busy=false;$('machineState').textContent='เสร็จสิ้น';$('machineState').className='pill';$('progressBar').style.width='100%';$('progressText').textContent='เครื่องผสมดินทำงานเสร็จแล้ว';$('commandStatus').textContent='สำเร็จ';$('startBtn').disabled=!currentCrop||!deviceOnline;}
    if(s.lastStatus==='running'){$('machineState').textContent='กำลังทำงาน';$('progressBar').style.width='55%';$('progressText').textContent='กำลังจ่ายดินตามคำสั่ง';$('commandStatus').textContent='กำลังทำงาน';}
    if(s.lastStatus==='error'){busy=false;$('machineState').textContent='เกิดข้อผิดพลาด';$('commandStatus').textContent='ผิดพลาด';$('startBtn').disabled=!currentCrop||!deviceOnline;}
  });
  setInterval(()=>{if(lastHeartbeatAt && Date.now()-lastHeartbeatAt>=30000){deviceOnline=false;setConnection('offline','ESP32 ออฟไลน์');$('deviceText').textContent='ไม่ได้รับสัญญาณ Heartbeat เกิน 30 วินาที';$('startBtn').disabled=true;}},5000);
}
async function startMix(){
  if(!db||!currentCrop||!deviceOnline||busy)return;
  busy=true;$('startBtn').disabled=true;$('machineState').textContent='กำลังส่งคำสั่ง';$('commandStatus').textContent='กำลังส่ง';$('progressBar').style.width='15%';$('progressText').textContent='กำลังส่งคำสั่งไปยัง Firebase';
  const commandRef=push(ref(db,'device/commands'));
  const command={id:commandRef.key,cropId:currentCrop.id,cropName:currentCrop.name,recipe:currentCrop.parts.map(([name,percent])=>({name,percent})),action:'DISPENSE_SOIL',status:'pending',createdAt:Date.now()};
  try{
    await set(commandRef,command);
    await set(ref(db,'device/currentCommand'),command);
    $('machineState').textContent='ส่งคำสั่งแล้ว';$('commandStatus').textContent='รอ ESP32';$('progressBar').style.width='30%';$('progressText').textContent='ส่งคำสั่งแล้ว รอเครื่องทำงาน';
    addHistory(currentCrop.name,'ส่งคำสั่งแล้ว');showToast(`ส่งคำสั่งผสมดินสำหรับ${currentCrop.name}แล้ว`);
  }catch(err){busy=false;$('startBtn').disabled=false;$('machineState').textContent='ส่งคำสั่งไม่สำเร็จ';$('commandStatus').textContent='ผิดพลาด';showToast('ส่งคำสั่งไม่สำเร็จ: '+err.message);}
}
function addHistory(name,status){const row=document.createElement('div');row.className='history-row';row.innerHTML=`<b>${name}</b><span>${new Date().toLocaleString('th-TH')}</span><span>${status}</span>`;$('historyList').prepend(row);}
async function init(){renderPlants();$('startBtn').addEventListener('click',startMix);$('refreshBtn').addEventListener('click',()=>{if(db){showToast('กำลังอ่านสถานะจาก Firebase');}else showToast('กรุณาตั้งค่า Firebase ใน app.js ก่อน');});$('menuToggle').addEventListener('click',()=>$('mainNav')?.classList.toggle('open'));
  if(!firebaseReady){setConnection('offline','ยังไม่ได้ตั้งค่า Firebase');$('deviceText').textContent='กรุณาใส่ Firebase Config ใน app.js';$('progressText').textContent='เว็บไซต์อยู่ในโหมดตัวอย่าง';return;}
  try{const app=initializeApp(firebaseConfig);const auth=getAuth(app);await signInAnonymously(auth);db=getDatabase(app);listenDevice();showToast('เชื่อมต่อ Firebase สำเร็จ');}
  catch(err){setConnection('offline','Firebase เชื่อมต่อไม่ได้');$('deviceText').textContent=err.message;console.error(err);}
}
init();
