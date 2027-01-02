import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';
const $=id=>document.getElementById(id);
function requestUpdateRollback(reason){
  try{window.__LF_REQUEST_UPDATE_ROLLBACK__?.(reason)}catch{}
}
function showRuntimeError(title,detail=''){
  const host=$('scene')||document.body;
  let panel=document.getElementById('runtimeErrorPanel');
  if(!panel){
    panel=document.createElement('div');
    panel.id='runtimeErrorPanel';
    Object.assign(panel.style,{position:'absolute',inset:'12px',zIndex:'20',overflow:'auto',padding:'18px',border:'1px solid #b85b5b',borderRadius:'10px',background:'#171015',color:'#fff',fontFamily:'system-ui,sans-serif',direction:'rtl',textAlign:'right',whiteSpace:'pre-wrap',fontSize:'14px'});
    host.append(panel);
  }
  panel.replaceChildren();
  const heading=document.createElement('strong');
  heading.textContent=title;
  heading.style.fontSize='17px';
  const message=document.createElement('p');
  message.textContent=detail||'לא התקבל פירוט נוסף.';
  const hint=document.createElement('p');
  hint.textContent='פרטי אבחון: '+navigator.userAgent+' | אזור תלת־ממד: '+(host.clientWidth||0)+'×'+(host.clientHeight||0);
  panel.append(heading,message,hint);
  requestUpdateRollback(title+': '+detail);
}
window.addEventListener('error',event=>{
  showRuntimeError('שגיאה בהפעלת סביבת התלת־ממד',event.message||event.error?.message||'שגיאת JavaScript לא מזוהה');
});
window.addEventListener('unhandledrejection',event=>{
  showRuntimeError('פעולה פנימית נכשלה',event.reason?.message||String(event.reason||'שגיאה לא מזוהה'));
});
const appShell=$('appShell');
const panel=$('controlPanel'),panelBackdrop=$('panelBackdrop'),panelToggle=$('panelToggle');
function setPanelOpen(open){
  panel.classList.toggle('open',open);
  panelBackdrop.hidden=!open;
  panelToggle.setAttribute('aria-expanded',String(open));
  panel.inert=!open;
}
panel.inert=true;
panelToggle.addEventListener('click',()=>setPanelOpen(!panel.classList.contains('open')));
$('panelClose').addEventListener('click',()=>setPanelOpen(false));
panelBackdrop.addEventListener('click',()=>setPanelOpen(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape')setPanelOpen(false)});
$('centerBtn').addEventListener('click',()=>frameTerrain());
// Long press must not select text or open the iOS magnifier outside real inputs.
document.addEventListener('contextmenu',e=>{if(!e.target.closest('input,textarea,select'))e.preventDefault()});
document.addEventListener('selectstart',e=>{if(!e.target.closest('input,textarea,select'))e.preventDefault()});
window.__LF_UPDATE_BUSY__=false;
let updateBusySince=0;
function setUpdateBusy(value){window.__LF_UPDATE_BUSY__=!!value;updateBusySince=value?Date.now():0;window.dispatchEvent(new Event('lf-update-busy-change'))}
// A busy flag left behind by a pointer released outside the canvas must not
// block in-app updates forever (update only after full close/reopen).
window.__LF_CLEAR_STALE_UPDATE_BUSY__=()=>{if(window.__LF_UPDATE_BUSY__&&!down&&Date.now()-updateBusySince>5000){setUpdateBusy(false);return true}return false};
const S={w:600,d:400,nx:121,nz:81,h:[],original:[],cols:6,rows:4,selected:null,levels:{},proposals:[],log:[],edit:false,tool:'raise',radius:18,strength:.8};
const KEY='live-factory-ground-zero-v4';
const base=(x,z)=>5+2.8*Math.sin(x/95)*Math.cos(z/83)+1.4*Math.sin((x+z)/47)+.6*Math.cos(z/29);
function generate(){S.h=Array.from({length:S.nz},(_,j)=>Array.from({length:S.nx},(_,i)=>base((i/(S.nx-1)-.5)*S.w,(j/(S.nz-1)-.5)*S.d)));S.original=S.h.map(r=>r.slice())}generate();
const scene=new THREE.Scene();scene.background=new THREE.Color(0x0b1219);
const camera=new THREE.PerspectiveCamera(48,1,.1,3000);camera.position.set(420,390,500);
let renderer;try{renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'low-power'});}catch(error){showRuntimeError('לא ניתן להפעיל תלת־ממד (WebGL)',error?.message||String(error));throw error;}renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.25));$('scene').append(renderer.domElement);
let webglContextLost=false,animationFrame=0,disposed=false;
renderer.domElement.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  webglContextLost=true;
  stopAnimation();
  showRuntimeError('חיבור התלת־ממד אבד','Safari איבד זמנית את חיבור הגרפיקה. האפליקציה תנסה לשחזר את התצוגה אוטומטית כשהדפדפן יחזיר את WebGL. אם השחזור לא יצליח, סגור לשוניות כבדות ונסה לרענן.');
});
renderer.domElement.addEventListener('webglcontextrestored',()=>{
  if(disposed)return;
  webglContextLost=false;
  $('runtimeErrorPanel')?.remove();
  scheduleResize();
  startAnimation();
});
// In portrait the shell is rotated 90deg in software; swap pointer axes so
// dragging/pinching follow the landscape view the user actually sees.
const portraitQuery=window.matchMedia('(orientation: portrait)');
// Manual rotate button: the app opens upright in portrait. One tap rotates
// the shell to landscape in software, inside the app, even with iPhone
// rotation lock on, so the user never needs Control Center. After rotating
// there is no return-to-portrait button at all: the button disappears and
// nothing toggles back. In true landscape there is no second rotation and
// no rotate button.
const rotateBtn=$('rotateBtn');
const isSoftwareRotated=()=>portraitQuery.matches&&appShell.classList.contains('rotate-on');
function syncRotateBtn(){
  rotateBtn.hidden=isSoftwareRotated()||!portraitQuery.matches;
  rotateBtn.textContent='↻ סיבוב לרוחב';
  rotateBtn.setAttribute('aria-label','סיבוב הממשק לרוחב');
}
rotateBtn.addEventListener('click',()=>{
  appShell.classList.add('rotate-on');
  syncRotateBtn();
  scheduleResize();
  // Reframe after the shell settles so the whole lot stays inside the
  // visible band above the status rows in both orientations.
  requestAnimationFrame(()=>requestAnimationFrame(()=>frameTerrain()));
  setTimeout(()=>frameTerrain(),260);
});
portraitQuery.addEventListener?.('change',syncRotateBtn);
syncRotateBtn();
for(const type of ['pointerdown','pointermove','pointerup','pointercancel']){
  renderer.domElement.addEventListener(type,e=>{
    if(!isSoftwareRotated())return;
    const x=e.clientX,y=e.clientY;
    Object.defineProperty(e,'clientX',{value:y});
    Object.defineProperty(e,'clientY',{value:x});
    Object.defineProperty(e,'pageX',{value:e.pageY});
    Object.defineProperty(e,'pageY',{value:e.pageX});
  });
}
const controls=new OrbitControls(camera,renderer.domElement);
const reducedMotionQuery=window.matchMedia('(prefers-reduced-motion: reduce)');
controls.enableDamping=!reducedMotionQuery.matches;
reducedMotionQuery.addEventListener?.('change',()=>{controls.enableDamping=!reducedMotionQuery.matches});
controls.target.set(0,4,0);controls.maxPolarAngle=Math.PI*.48;
controls.minDistance=80;controls.maxDistance=2600;
scene.add(new THREE.HemisphereLight(0xc8e5ff,0x293323,2));const sun=new THREE.DirectionalLight(0xffffff,1.4);sun.position.set(-250,450,200);scene.add(sun);
let terrain,grid,outline,outerGround;const zones=new THREE.Group(),levels=new THREE.Group();scene.add(zones,levels);
const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();let down=null;
function heightAt(x,z){
  const fx=THREE.MathUtils.clamp((x/S.w+.5)*(S.nx-1),0,S.nx-1.001);
  const fz=THREE.MathUtils.clamp((z/S.d+.5)*(S.nz-1),0,S.nz-1.001);
  const i=Math.floor(fx),j=Math.floor(fz),tx=fx-i,tz=fz-j;
  const a=S.h[j][i],b=S.h[j][i+1],c=S.h[j+1][i],d=S.h[j+1][i+1];
  return a+(b-a)*tx+(c-a)*tz+(a-b-c+d)*tx*tz;
}
function surfaceLine(points,offset){
  const pts=[];
  for(let k=0;k<points.length-1;k++){
    const [x0,z0]=points[k],[x1,z1]=points[k+1];
    const steps=Math.max(1,Math.ceil(Math.hypot(x1-x0,z1-z0)/10));
    for(let t=0;t<steps;t++){
      const ax=x0+(x1-x0)*t/steps,az=z0+(z1-z0)*t/steps;
      const bx=x0+(x1-x0)*(t+1)/steps,bz=z0+(z1-z0)*(t+1)/steps;
      pts.push(ax,heightAt(ax,az)+offset,az,bx,heightAt(bx,bz)+offset,bz);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
  return g;
}
function drawGrid(){
  if(grid){scene.remove(grid);grid.geometry.dispose();grid.material.dispose()}
  // Minor grid inside the lot boundary only, following the terrain surface
  // with a small fixed offset so it is visible and does not flicker.
  const pts=[],step=20;
  for(let x=-S.w/2;x<=S.w/2+.01;x+=step)pts.push([x,-S.d/2],[x,S.d/2]);
  for(let z=-S.d/2;z<=S.d/2+.01;z+=step)pts.push([-S.w/2,z],[S.w/2,z]);
  const segs=[];
  for(let k=0;k<pts.length;k+=2)segs.push(pts[k],pts[k+1]);
  const pos=[];
  for(let k=0;k<segs.length;k+=2){
    const g=surfaceLine([segs[k],segs[k+1]],.18);
    pos.push(...g.attributes.position.array);g.dispose();
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  grid=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0x718395,transparent:true,opacity:.75}));
  scene.add(grid);
  if(outline){scene.remove(outline);outline.geometry.dispose();outline.material.dispose()}
  const edge=[[-S.w/2,-S.d/2],[S.w/2,-S.d/2],[S.w/2,S.d/2],[-S.w/2,S.d/2],[-S.w/2,-S.d/2]];
  outline=new THREE.LineSegments(surfaceLine(edge,.3),new THREE.LineBasicMaterial({color:0x9ad8c7}));
  scene.add(outline);
  // Ground surface continues to the screen edges (same terrain colour);
  // the grid itself stays inside the lot boundary.
  if(outerGround){scene.remove(outerGround);outerGround.geometry.dispose();outerGround.material.dispose()}
  outerGround=new THREE.Mesh(
    new THREE.PlaneGeometry(6000,6000).rotateX(-Math.PI/2),
    new THREE.MeshStandardMaterial({color:new THREE.Color().setRGB(.2,.38,.22),roughness:1})
  );
  outerGround.position.y=-.05;
  scene.add(outerGround);
}
function disposeGroupResources(group){const geometries=new Set(),materials=new Set();group.traverse(object=>{if(object.geometry)geometries.add(object.geometry);if(object.material){for(const material of Array.isArray(object.material)?object.material:[object.material])if(material)materials.add(material)}});group.clear();geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose())}
function drawZones(){
  disposeGroupResources(zones);
  const mat=new THREE.LineBasicMaterial({color:0x8ba1b3,transparent:true,opacity:.9});
  for(let c=1;c<S.cols;c++){const x=-S.w/2+c*S.w/S.cols;zones.add(new THREE.LineSegments(surfaceLine([[x,-S.d/2],[x,S.d/2]],.26),mat))}
  for(let r=1;r<S.rows;r++){const z=-S.d/2+r*S.d/S.rows;zones.add(new THREE.LineSegments(surfaceLine([[-S.w/2,z],[S.w/2,z]],.26),mat))}
}
function drawLevels(){disposeGroupResources(levels);for(const [key,y] of Object.entries(S.levels)){const [c,r]=key.split('-').map(Number),x0=-S.w/2+c*S.w/S.cols,x1=x0+S.w/S.cols,z0=-S.d/2+r*S.d/S.rows,z1=z0+S.d/S.rows;const pts=[[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1],[x0,y,z0]].map(p=>new THREE.Vector3(...p));levels.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0xffc66d})))}}
function buildTerrain(){const g=new THREE.PlaneGeometry(S.w,S.d,S.nx-1,S.nz-1);g.rotateX(-Math.PI/2);const pos=g.attributes.position;let k=0,colors=[];for(let j=0;j<S.nz;j++)for(let i=0;i<S.nx;i++){const h=S.h[j][i];pos.setY(k++,h);const t=THREE.MathUtils.clamp((h+1)/13,0,1),c=new THREE.Color().setRGB(.18+t*.12,.34+t*.2,.2+t*.08);colors.push(c.r,c.g,c.b)}g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();if(terrain){scene.remove(terrain);terrain.geometry.dispose();terrain.material.dispose()}terrain=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));scene.add(terrain);drawGrid();drawZones();drawLevels();metrics()}
function syncViewportMetrics(){
  const root=document.documentElement;
  // Keep viewport measurements available for diagnostics; layout follows native CSS orientation.
  const width=Math.max(1,Math.round(root.clientWidth||window.innerWidth||0));
  const height=Math.max(1,Math.round(window.visualViewport?.height||root.clientHeight||window.innerHeight||0));
  root.style.setProperty('--lf-layout-width',width+'px');
  root.style.setProperty('--lf-layout-height',height+'px');
}
function resize(){
  syncViewportMetrics();
  const el=$('scene');
  const w=Math.round(el.clientWidth);
  const h=Math.round(el.clientHeight);
  if(!w||!h)return;
  camera.aspect=w/h;
  if(viewShiftFraction)camera.setViewOffset(w,h,0,viewShiftFraction*h,w,h);
  camera.updateProjectionMatrix();
  if(disposed||webglContextLost)return;
  renderer.setSize(w,h,false);
  if(!framedOnce){framedOnce=true;frameTerrain()}
}
let resizeFrame=0;
function scheduleResize(){
  if(resizeFrame)cancelAnimationFrame(resizeFrame);
  resizeFrame=requestAnimationFrame(()=>{
    resizeFrame=0;
    syncViewportMetrics();
    resize();
    // iOS Safari may settle viewport and orientation metrics after returning to the app.
    [80,240,500].forEach(delay=>setTimeout(()=>{syncViewportMetrics();resize()},delay));
  });
}
const sceneElement=$('scene');
const sceneResizeObserver=new ResizeObserver(scheduleResize);
sceneResizeObserver.observe(sceneElement);
window.addEventListener('resize',scheduleResize,{passive:true});
window.addEventListener('orientationchange',scheduleResize,{passive:true});
window.addEventListener('pageshow',scheduleResize);
window.addEventListener('focus',scheduleResize);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){scheduleResize();startAnimation()}else stopAnimation()});
if(window.visualViewport){
  window.visualViewport.addEventListener('resize',scheduleResize,{passive:true});
  window.visualViewport.addEventListener('scroll',scheduleResize,{passive:true});
}
if(screen.orientation)screen.orientation.addEventListener?.('change',scheduleResize);
if(window.matchMedia){
  const orientationQuery=window.matchMedia('(orientation: landscape)');
  orientationQuery.addEventListener?.('change',scheduleResize);
}
scheduleResize();
buildTerrain();
let framedOnce=false;
let viewShiftFraction=0;
function frameTerrain(){
  const el=$('scene');
  const w=el.clientWidth,h=el.clientHeight;
  if(!w||!h)return;
  camera.aspect=w/h;
  const target=new THREE.Vector3(0,4,0);
  const dir=new THREE.Vector3(.12,.85,1).normalize();
  const corners=[];
  for(const x of[-S.w/2,S.w/2])for(const z of[-S.d/2,S.d/2])for(const y of[0,10])corners.push(new THREE.Vector3(x,y,z));
  // The status rows (legend + footer) overlay the bottom of the viewport, so
  // the lot must fit in the visible band above them, not the full canvas.
  // offsetTop is layout space, so it stays correct in the rotated portrait shell.
  const overlayTops=[document.querySelector('.legend'),document.querySelector('footer')]
    .filter(Boolean).map(n=>n.offsetTop).filter(t=>t>0&&t<h);
  const bottomInset=overlayTops.length?h-Math.min(...overlayTops)+8:8;
  const yLow=-1+2*bottomInset/h;
  const yHigh=.97;
  // Shift the image up so the lot is centred in the visible band.
  viewShiftFraction=((yLow+yHigh)/2)/2;
  camera.setViewOffset(w,h,0,viewShiftFraction*h,w,h);
  const extentAt=d=>{
    camera.position.copy(target).addScaledVector(dir,d);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    let extent=0;
    for(const c of corners){
      const v=c.clone().project(camera);
      // Normalise into the visible band: 1 means exactly at its edge.
      const ny=(v.y-(yLow+yHigh)/2)/((yHigh-yLow)/2);
      extent=Math.max(extent,Math.abs(v.x)/.97,Math.abs(ny));
    }
    return extent;
  };
  // Binary search: whole lot inside the visible band, as large as possible.
  let lo=50,hi=Math.max(S.w,S.d)*6;
  for(let iter=0;iter<24;iter++){
    const mid=(lo+hi)/2;
    if(extentAt(mid)>1)lo=mid;else hi=mid;
  }
  const dist=hi;
  camera.position.copy(target).addScaledVector(dir,dist);
  controls.target.copy(target);
  camera.lookAt(target);
  controls.update();
}
function zoneStats(c,r){const lastI=S.nx-1,lastJ=S.nz-1;let i0=Math.max(0,Math.min(lastI,Math.floor(c*S.nx/S.cols))),i1=Math.max(0,Math.min(lastI,Math.floor((c+1)*S.nx/S.cols))),j0=Math.max(0,Math.min(lastJ,Math.floor(r*S.nz/S.rows))),j1=Math.max(0,Math.min(lastJ,Math.floor((r+1)*S.nz/S.rows))),min=Infinity,max=-Infinity,sum=0,n=0;for(let j=j0;j<=j1;j++){const row=S.h[j];if(!Array.isArray(row))continue;for(let i=i0;i<=i1;i++){const v=row[i];if(!Number.isFinite(v))continue;min=Math.min(min,v);max=Math.max(max,v);sum+=v;n++}}return{min:n?min:0,max:n?max:0,avg:n?sum/n:0,area:S.w/S.cols*S.d/S.rows}}
function metrics(){if(!S.selected){$('zoneName').textContent='לא נבחר אזור';$('zoneArea').textContent=$('zoneAvg').textContent=$('zoneRange').textContent='—';return}const[c,r]=S.selected.split('-').map(Number),m=zoneStats(c,r);$('zoneName').textContent='אזור '+(c+1)+'-'+(r+1);$('zoneArea').textContent=Math.round(m.area).toLocaleString('he-IL')+' מ״ר';$('zoneAvg').textContent=m.avg.toFixed(2)+' מ׳';$('zoneRange').textContent=m.min.toFixed(1)+'–'+m.max.toFixed(1)+' מ׳'}
function hit(e){
  const b=renderer.domElement.getBoundingClientRect();
  if(isSoftwareRotated()){
    // clientX/clientY were axis-swapped: clientX runs along the landscape
    // width (screen height), clientY along the landscape height (screen width).
    pointer.x=e.clientX/b.height*2-1;
    pointer.y=1-(b.width-e.clientY)/b.width*2;
  }else{
    pointer.x=(e.clientX-b.left)/b.width*2-1;
    pointer.y=-(e.clientY-b.top)/b.height*2+1;
  }
  ray.setFromCamera(pointer,camera);
  return ray.intersectObject(terrain)[0];
}
function select(p){const c=Math.max(0,Math.min(S.cols-1,Math.floor((p.x+S.w/2)/S.w*S.cols))),r=Math.max(0,Math.min(S.rows-1,Math.floor((p.z+S.d/2)/S.d*S.rows)));S.selected=c+'-'+r;metrics()}
function paint(p){let changed=false;for(let j=0;j<S.nz;j++)for(let i=0;i<S.nx;i++){const x=(i/(S.nx-1)-.5)*S.w,z=(j/(S.nz-1)-.5)*S.d,d=Math.hypot(x-p.x,z-p.z);if(d>S.radius)continue;const w=(1-d/S.radius)**2*S.strength,old=S.h[j][i];let v=old;if(S.tool==='raise')v+=w*.22;else if(S.tool==='lower')v-=w*.22;else if(S.tool==='flatten')v+=(0-old)*Math.min(.25,w*.2);else{let sum=0,n=0;for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){const row=S.h[j+dj];if(row&&row[i+di]!==undefined){sum+=row[i+di];n++}}v+=(sum/n-old)*Math.min(.8,w*.18)}if(v!==old){S.h[j][i]=v;changed=true}}if(changed){let k=0,pos=terrain.geometry.attributes.position;for(let j=0;j<S.nz;j++)for(let i=0;i<S.nx;i++)pos.setY(k++,S.h[j][i]);pos.needsUpdate=true;terrain.geometry.computeVertexNormals();metrics()}}
renderer.domElement.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};setUpdateBusy(true);if(S.edit){controls.enabled=false;const h=hit(e);if(h)paint(h.point)}});
renderer.domElement.addEventListener('pointermove',e=>{if(down&&S.edit){const h=hit(e);if(h)paint(h.point)}});
renderer.domElement.addEventListener('pointerup',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<6){const h=hit(e);if(h&&!S.edit)select(h.point)}if(S.edit)save();down=null;controls.enabled=true;setUpdateBusy(false)});
renderer.domElement.addEventListener('pointercancel',()=>{down=null;controls.enabled=true;setUpdateBusy(false)});
window.addEventListener('pointerup',()=>{if(down&&S.edit){drawGrid();drawZones()}down=null;controls.enabled=true;setUpdateBusy(false)});
window.addEventListener('pointercancel',()=>{down=null;controls.enabled=true;setUpdateBusy(false)});
$('editToggle').onclick=()=>{S.edit=!S.edit;$('editToggle').textContent='הפעלת עריכת קרקע: '+(S.edit?'פעיל':'כבוי');$('modeLabel').textContent=S.edit?'מצב עריכת קרקע':'מצב ניווט';renderer.domElement.style.cursor=S.edit?'crosshair':'grab'};
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{S.tool=b.dataset.tool;document.querySelectorAll('[data-tool]').forEach(x=>x.classList.toggle('primary',x===b))});
$('radius').oninput=e=>{S.radius=+e.target.value;$('radiusOut').textContent=e.target.value};$('strength').oninput=e=>{S.strength=+e.target.value;$('strengthOut').textContent=e.target.value};
function save(){
  try{
    const payload=JSON.stringify({w:S.w,d:S.d,nx:S.nx,nz:S.nz,h:S.h,cols:S.cols,rows:S.rows,levels:S.levels,proposals:S.proposals,log:S.log});
    localStorage.setItem(KEY,payload);
    // Verify the save actually landed before any silent update may proceed.
    const back=localStorage.getItem(KEY);
    if(back!==payload)throw new Error('save verification failed');
    const parsed=JSON.parse(back);
    if(parsed.w!==S.w||parsed.d!==S.d||!Array.isArray(parsed.h)||parsed.h.length!==S.nz)throw new Error('save verification failed');
    $('saveState').textContent='נשמר במכשיר';
    return true;
  }catch(e){$('saveState').textContent='השמירה נכשלה';return false}
}
window.__LF_SAVE_BEFORE_UPDATE__=save;
$('saveBtn').onclick=save;
$('loadBtn').onclick=()=>{try{const d=JSON.parse(localStorage.getItem(KEY));if(!d||d.nx!==S.nx||d.nz!==S.nz||!Array.isArray(d.h)||d.h.length!==S.nz||d.h.some(r=>!Array.isArray(r)||r.length!==S.nx||r.some(v=>!Number.isFinite(v))))throw Error('לא נמצאה שמירה תקינה');Object.assign(S,{w:d.w,d:d.d,h:d.h,cols:d.cols,rows:d.rows,levels:d.levels||{},proposals:d.proposals||[],log:d.log||[]});sync();$('saveState').textContent='נטען מהמכשיר'}catch(e){alert(e.message)}};
function sync(){$('plotWidth').value=S.w;$('plotDepth').value=S.d;$('cols').value=S.cols;$('rows').value=S.rows;renderProposals();renderLog();buildTerrain();frameTerrain()}
$('applyPlot').onclick=()=>{const w=+$('plotWidth').value,d=+$('plotDepth').value;if(w<100||d<100||w>2000||d>2000)return alert('יש להזין מידות בין 100 ל־2000 מטר.');if(!confirm('עדכון המגרש ייצור קרקע חדשה וימחק את הפיסול הנוכחי. להמשיך?'))return;S.w=w;S.d=d;S.cols=Math.max(1,Math.min(30,+$('cols').value||1));S.rows=Math.max(1,Math.min(30,+$('rows').value||1));S.levels={};S.selected=null;generate();buildTerrain();frameTerrain();save()};
$('setLevel').onclick=()=>{if(!S.selected)return alert('בחר תחילה אזור במפה');S.levels[S.selected]=+$('targetLevel').value;drawLevels();save()};
$('resetBtn').onclick=()=>{if(!confirm('לאפס לקרקע המקורית?'))return;S.h=S.original.map(r=>r.slice());S.levels={};buildTerrain();save()};
function exportData(){return{w:S.w,d:S.d,nx:S.nx,nz:S.nz,h:S.h,cols:S.cols,rows:S.rows,levels:S.levels,proposals:S.proposals,log:S.log}}
$('exportBtn').onclick=()=>{const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(exportData())],{type:'application/json'}));a.href=u;a.download='live-factory-ground-zero.json';a.click();URL.revokeObjectURL(u)};
$('importBtn').onclick=()=>$('fileInput').click();$('fileInput').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(f.size>12*1024*1024)return alert('הקובץ גדול מדי');setUpdateBusy(true);try{const d=JSON.parse(await f.text());if(!d||d.nx!==S.nx||d.nz!==S.nz||!Array.isArray(d.h)||d.h.length!==S.nz||d.h.some(r=>!Array.isArray(r)||r.length!==S.nx||r.some(v=>!Number.isFinite(v))))throw Error('מבנה הקובץ אינו תקין');Object.assign(S,{w:d.w,d:d.d,h:d.h,cols:d.cols,rows:d.rows,levels:d.levels||{},proposals:d.proposals||[],log:d.log||[]});sync();save()}catch(err){alert('ייבוא נכשל: '+err.message)}finally{e.target.value='';setUpdateBusy(false)}};
function renderLog(){$('decisionLog').replaceChildren(...S.log.map(t=>{const li=document.createElement('li');li.textContent=t;return li}))}
function renderProposals(){$('proposals').replaceChildren(...S.proposals.map(p=>{const el=document.createElement('div');el.className='proposal';const title=document.createElement('b'),meta=document.createElement('small'),body=document.createElement('p');title.textContent=p.title;meta.textContent=p.domain+' · '+p.status;body.textContent=p.text;el.append(title,meta,body);if(p.status==='ממתינה'){const actions=document.createElement('div');actions.className='actions';for(const status of ['אושרה','נדחתה']){const b=document.createElement('button');b.textContent=status;b.onclick=()=>{p.status=status;S.log.unshift(new Date().toLocaleString('he-IL')+' — '+p.title+': '+status);renderProposals();renderLog();save()};actions.append(b)}el.append(actions)}return el}))}
$('addProposal').onclick=()=>{const title=$('proposalTitle').value.trim(),text=$('proposalText').value.trim();if(!title||!text)return alert('יש למלא כותרת ותיאור');S.proposals.unshift({title,text,domain:$('domain').value,status:'ממתינה'});$('proposalTitle').value='';$('proposalText').value='';renderProposals();save()};
function animate(){
  animationFrame=0;
  if(disposed||webglContextLost||document.visibilityState!=='visible')return;
  controls.update();
  renderer.render(scene,camera);
  animationFrame=requestAnimationFrame(animate);
}
function startAnimation(){if(disposed||webglContextLost||document.visibilityState!=='visible'||animationFrame)return;animationFrame=requestAnimationFrame(animate)}
function stopAnimation(){if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0}}
startAnimation();
window.addEventListener('pageshow',()=>{if(!webglContextLost){scheduleResize();startAnimation()}});
window.addEventListener('pagehide',event=>{
  stopAnimation();
  if(event.persisted)return;
  disposed=true;
  sceneResizeObserver.disconnect();
  terrain?.geometry.dispose();terrain?.material.dispose();
  disposeGroupResources(zones);disposeGroupResources(levels);
  if(grid){scene.remove(grid);grid.geometry.dispose();grid.material.dispose();grid=null}
  if(outline){scene.remove(outline);outline.geometry.dispose();outline.material.dispose();outline=null}
  controls.dispose();renderer.dispose();
});
const UPDATE_BUILD_INFO_URL=new URL('./build-info.json',location.href);
const APP_BUILD_ID=document.querySelector('meta[name="lf-build-id"]')?.content||'';
const ACTIVE_BUILD=APP_BUILD_ID.split('-').pop()||'לא ידוע';
function formatBuildDate(value){const date=new Date(value);return Number.isNaN(date.getTime())?'תאריך לא זמין':date.toLocaleString('he-IL')}
async function showInstalledBuild(){
  const label=$('versionLabel');
  try{
    const response=await fetch(UPDATE_BUILD_INFO_URL,{cache:'no-store'});
    if(!response.ok)throw new Error('Build info unavailable');
    const info=await response.json();
    label.textContent='GROUND ZERO · 0.5.3 · פעיל '+ACTIVE_BUILD+' · בשרת '+info.build;
    const status=$('updateStatus');
    if(status&&String(info.build)===ACTIVE_BUILD&&/ממתינה|בודק/.test(status.textContent))status.textContent='בדיקת עדכונים: השרת והאפליקציה באותה גרסה.';
  }catch{label.textContent='GROUND ZERO · 0.5.3 · פעיל '+ACTIVE_BUILD+' · פרטי שרת לא זמינים'}
}
showInstalledBuild();
setTimeout(()=>{
  window.__LF_APP_READY__=true;
  try{sessionStorage.removeItem('lf-update-activation-pending');sessionStorage.removeItem('lf-recovery-rollback-attempted');}catch{}
  window.dispatchEvent(new Event('lf-app-ready'));
},5000);
