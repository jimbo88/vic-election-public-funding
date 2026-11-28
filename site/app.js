const $=s=>document.querySelector(s), money=n=>new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',maximumFractionDigits:0}).format(n), number=n=>new Intl.NumberFormat('en-AU').format(n), key=s=>s.toLowerCase().replace(/\s+(district|region)$/,'').trim();
const voteValue=(row,chamber)=>row.percent>=4?row.votes*(chamber==='assembly'?7.7:3.84):0;
let house='assembly', selected='', results=null, maps={}, view={x:0,y:0,w:800,h:440}, displayedView={...view}, zoomFrame=null, dragging=null, moved=false;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderDetail(){let c=results?.houses[house].contests.find(x=>key(x.name)===key(selected));let rate=house==='assembly'?7.7:3.84;if(!selected){$('#detail').innerHTML='<p class="eyebrow">ELECTORATE DETAIL</p><h3>Choose a place</h3><p class="hint">Select a district or region to see its first preference votes and indicative vote values.</p>';return}if(!c){$('#detail').innerHTML=`<p class="eyebrow">ELECTORATE DETAIL</p><h3>${esc(selected)}</h3><p class="hint">No results are available for this area in the current feed.</p>`;return}if(c.unavailable){$('#detail').innerHTML=`<p class="eyebrow">ELECTORATE DETAIL</p><h3>${esc(c.name)}</h3><p class="hint">Results are unavailable because the VEC page could not be verified. <a href="${esc(c.url)}">View the VEC page</a>.</p>`;return}let total=c.rows.reduce((a,r)=>a+voteValue(r,house),0);$('#detail').innerHTML=`<p class="eyebrow">${house==='assembly'?'ASSEMBLY DISTRICT':'COUNCIL REGION'}</p><h3>${esc(c.name)}</h3>${c.stale?'<p class="hint"><strong>Previous results:</strong> the latest VEC page could not be verified.</p>':''}<p class="meta">${number(c.formal)} formal votes counted${c.updated?' &middot; VEC updated '+esc(c.updated):''}</p><div class="stat"><small>INDICATIVE VALUE OF REPORTED VOTES</small><strong>${money(total)}</strong><small>Subject to final eligibility and expenditure limits</small></div><p class="eyebrow">FIRST PREFERENCES</p>${c.rows.map(r=>`<div class="row"><div class="rowtop"><span>${esc(r.party)}</span><span>${money(voteValue(r,house))}</span></div><small>${r.name&&r.name!==r.party?esc(r.name)+' · ':''}${number(r.votes)} votes · ${r.percent.toFixed(1)}% of formal votes &middot; ${r.percent>=4?'4% threshold reached':'below 4% threshold'}</small><div class="bar"><span style="width:${Math.min(100,r.percent)}%"></span></div></div>`).join('')||'<p class="hint">No votes reported yet.</p>'}`}
function draw(){if(zoomFrame!==null){cancelAnimationFrame(zoomFrame);zoomFrame=null}displayedView={...view};const geo=maps[house], prop=house==='assembly'?'district_label':'region_label';const coords=[];for(const f of geo.features){let walk=x=>{if(typeof x[0]==='number')coords.push(x);else x.forEach(walk)};walk(f.geometry.coordinates)}const xs=coords.map(p=>p[0]),ys=coords.map(p=>-p[1]);let minx=Infinity,maxx=-Infinity,miny=Infinity,maxy=-Infinity;for(let i=0;i<xs.length;i++){minx=Math.min(minx,xs[i]);maxx=Math.max(maxx,xs[i]);miny=Math.min(miny,ys[i]);maxy=Math.max(maxy,ys[i])}let w=800,h=440,scale=Math.min((w-20)/(maxx-minx),(h-20)/(maxy-miny)),ox=(w-(maxx-minx)*scale)/2,oy=(h-(maxy-miny)*scale)/2;const path=ring=>ring.map((p,i)=>`${i?'L':'M'}${((p[0]-minx)*scale+ox).toFixed(1)},${((-p[1]-miny)*scale+oy).toFixed(1)}`).join('')+'Z';$('#map').innerHTML=`<svg viewBox="${view.x} ${view.y} ${view.w} ${view.h}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Select an electorate">${geo.features.map(f=>{let polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;let d=polys.map(p=>p.map(path).join('')).join('');let name=f.properties[prop];return `<path class="area ${key(name)===key(selected)?'selected':''}" fill-rule="evenodd" d="${d}" tabindex="0" role="button" aria-label="${esc(name)}" data-name="${esc(name)}"><title>${esc(name)}</title></path>`}).join('')}</svg>`;document.querySelectorAll('.area').forEach(el=>{el.addEventListener('click',()=>{if(!moved)choose(el.dataset.name)});el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();moved=false;choose(el.dataset.name)}})});$('#chooser').innerHTML='<option value="">Select an electorate</option>'+geo.features.map(f=>f.properties[prop]).sort().map(n=>`<option ${key(n)===key(selected)?'selected':''}>${esc(n)}</option>`).join('');renderDetail()}
function choose(n){selected=n;hideTooltip();draw();saveLocation()}document.querySelectorAll('[data-house]').forEach(b=>b.onclick=()=>{hideTooltip();house=b.dataset.house;selected='';view={x:0,y:0,w:800,h:440};displayedView={...view};if(zoomFrame!==null){cancelAnimationFrame(zoomFrame);zoomFrame=null}document.querySelectorAll('[data-house]').forEach(x=>x.classList.toggle('active',x===b));$('#maptitle').textContent=house==='assembly'?'Lower house districts':'Upper house regions';draw();saveLocation()});$('#chooser').onchange=e=>choose(e.target.value);

function updateView(animate=false){
  const svg=$('#map svg');if(!svg)return;
  if(!animate){if(zoomFrame!==null)cancelAnimationFrame(zoomFrame);zoomFrame=null;displayedView={...view};svg.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);return}
  if(zoomFrame!==null)return;
  let previousTime=null;
  function frame(now){
    const elapsed=previousTime===null?16:Math.min(50,now-previousTime);previousTime=now;
    const fraction=1-Math.exp(-elapsed/65);let remaining=0;
    for(const k of ['x','y','w','h']){displayedView[k]+=(view[k]-displayedView[k])*fraction;remaining=Math.max(remaining,Math.abs(view[k]-displayedView[k]))}
    if(remaining<0.01){displayedView={...view};zoomFrame=null}else zoomFrame=requestAnimationFrame(frame);
    svg.setAttribute('viewBox',`${displayedView.x} ${displayedView.y} ${displayedView.w} ${displayedView.h}`);
  }
  zoomFrame=requestAnimationFrame(frame);
}
function clampView(){view.x=Math.max(0,Math.min(800-view.w,view.x));view.y=Math.max(0,Math.min(440-view.h,view.y))}
function zoom(factor,px=.5,py=.5){const width=Math.max(800/16,Math.min(800,view.w*factor));const height=width*440/800;view.x+=(view.w-width)*px;view.y+=(view.h-height)*py;view.w=width;view.h=height;clampView();updateView(true)}
$('#zoom-in').onclick=()=>zoom(1/1.25);$('#zoom-out').onclick=()=>zoom(1.25);$('#zoom-reset').onclick=()=>{view={x:0,y:0,w:800,h:440};updateView(true)};
const tooltip=$('#map-tooltip');
function hideTooltip(){tooltip.hidden=true}
function showTooltip(e){const area=e.target.closest('.area');if(!area||dragging){hideTooltip();return}tooltip.textContent=area.dataset.name;tooltip.hidden=false;const frame=tooltip.parentElement.getBoundingClientRect();const width=tooltip.offsetWidth,height=tooltip.offsetHeight;tooltip.style.left=Math.max(4,Math.min(frame.width-width-4,e.clientX-frame.left+14))+'px';tooltip.style.top=Math.max(4,Math.min(frame.height-height-4,e.clientY-frame.top+14))+'px'}
const map=$('#map');map.addEventListener('pointermove',showTooltip);map.addEventListener('pointerleave',hideTooltip);map.addEventListener('pointerdown',hideTooltip);map.addEventListener('wheel',e=>{e.preventDefault();const svg=map.querySelector('svg'),box=map.getBoundingClientRect();if(!svg)return;const matrix=svg.getScreenCTM();if(!matrix)return;const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?box.height:1);if(delta)zoom(Math.exp(Math.max(-120,Math.min(120,delta))*0.0018),Math.max(0,Math.min(1,(point.x-displayedView.x)/displayedView.w)),Math.max(0,Math.min(1,(point.y-displayedView.y)/displayedView.h)))},{passive:false});
map.addEventListener('pointerdown',e=>{if(e.button!==0)return;if(zoomFrame!==null){cancelAnimationFrame(zoomFrame);zoomFrame=null;view={...displayedView}}dragging={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY};moved=false;e.target.setPointerCapture(e.pointerId)});
map.addEventListener('pointermove',e=>{if(!dragging)return;const svg=map.querySelector('svg'),matrix=svg&&svg.getScreenCTM();if(!matrix)return;if(Math.hypot(e.clientX-dragging.startX,e.clientY-dragging.startY)>4)moved=true;if(moved){view.x-=(e.clientX-dragging.x)/matrix.a;view.y-=(e.clientY-dragging.y)/matrix.d;clampView();updateView()}dragging.x=e.clientX;dragging.y=e.clientY});
map.addEventListener('pointerup',e=>{dragging=null;if(e.target.hasPointerCapture(e.pointerId))e.target.releasePointerCapture(e.pointerId)});map.addEventListener('pointercancel',()=>{dragging=null});

const summaryInfoButton=$('#summary-info-button'),summaryNote=$('#summary-note');
function setSummaryInfo(open){summaryNote.hidden=!open;summaryInfoButton.setAttribute('aria-expanded',String(open))}
summaryInfoButton.addEventListener('click',()=>setSummaryInfo(summaryNote.hidden));
document.addEventListener('click',e=>{if(!e.target.closest('.summary-info'))setSummaryInfo(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!summaryNote.hidden){setSummaryInfo(false);summaryInfoButton.focus()}});
let partySelection='',activeView='electorate';
const independentCouncilGroups=new Set(['abeysinghe, susantha','fisher, eve','mchugh, nick','raizada, rakesh','razos, peter']);
function partyEntries(){
  const grouped=new Map();
  for(const [chamber,data] of Object.entries(results.houses)) for(const contest of data.contests){
    if(contest.unavailable)continue;
    for(const row of contest.rows){
      const unidentifiedGroup=chamber==='council' && /^group\s+[a-z]+$/i.test(row.party.trim());
      const independent=(chamber==='assembly' && /^(independent|independent candidate)$/i.test(row.party.trim())) || (chamber==='council' && (unidentifiedGroup || independentCouncilGroups.has(row.party.trim().toLocaleLowerCase())));
      const label=unidentifiedGroup ? `${row.party.trim()} (${contest.name})` : independent ? `${row.name} (Independent)` : row.party.trim();
      if(!label)continue;
      const id=(independent?'candidate:':'group:')+label.toLocaleLowerCase();
      if(!grouped.has(id))grouped.set(id,{id,label,independent,entries:[]});
      grouped.get(id).entries.push({chamber,contest:contest.name,stale:!!contest.stale,...row});
    }
  }
  return [...grouped.values()].sort((a,b)=>b.entries.reduce((sum,r)=>sum+r.votes,0)-a.entries.reduce((sum,r)=>sum+r.votes,0)||a.label.localeCompare(b.label));
}
function renderSummary(){
  const entries=partyEntries();
  const totalFor=independent=>entries.filter(p=>p.independent===independent).reduce((sum,p)=>sum+p.entries.reduce((amount,r)=>amount+voteValue(r,r.chamber),0),0);
  const parties=totalFor(false),independents=totalFor(true);
  $('#summary-total').textContent=money(parties+independents);
  $('#summary-parties').textContent=money(parties);
  $('#summary-independent').textContent=money(independents);
  const contests=Object.values(results.houses).flatMap(h=>h.contests);
  const unavailable=contests.filter(c=>c.unavailable).length,stale=contests.filter(c=>c.stale).length;
  $('#summary-note').textContent='Estimates apply the 4% threshold to reported entries. Council groups without an identified affiliation are included with independents; named joint groups are included with parties. Actual entitlements depend on final eligibility and expenditure.'+(unavailable?` ${unavailable} electorate results unavailable.`:'')+(stale?` ${stale} electorate results use previous data.`:'');
}
function renderParties(){
  if(!results)return;
  const independentView=activeView==='independent';
  const parties=partyEntries().filter(p=>p.independent===independentView),query=$('#party-search').value.trim().toLocaleLowerCase();
  $('#party-eyebrow').textContent=independentView?'EXPLORE BY INDEPENDENT':'EXPLORE BY PARTY';
  $('#party-heading').textContent=independentView?'First preferences by independent':'First preferences by party';
  $('#party-intro').textContent=independentView?'Choose an independent candidate to see their reported votes.':'Choose a party or named joint group to see reported votes across Victoria.';
  $('#party-search-label').textContent=independentView?'Search independents':'Search parties';
  $('#party-search').placeholder=independentView?'Search independents':'Search parties';
  $('#party-list').setAttribute('aria-label',independentView?'Independent candidates':'Parties and named joint groups');
  $('#party-view').setAttribute('aria-label',independentView?'Results by independent':'Results by party');
  $('#party-note').textContent=independentView?'Independent Assembly candidates and Council groups without an identified party affiliation are listed individually. Council entries use group totals, which may include votes for other group members. Entries below 4% are shown as $0; values remain indicative.':'Names are grouped as reported by the VEC. Named Council joint groups are shown together; their votes are not split between parties. Council groups without a party name are included under independents. Entries below 4% are shown as $0; values remain indicative.';
  const shown=parties.filter(p=>p.label.toLocaleLowerCase().includes(query));
  $('#party-list').innerHTML=shown.length?shown.map(p=>`<button type="button" class="party-choice ${p.id===partySelection?'active':''}" data-party="${esc(p.id)}" aria-pressed="${p.id===partySelection}"><span>${esc(p.label)}</span><span class="party-votes">${number(p.entries.reduce((sum,r)=>sum+r.votes,0))} votes</span><span class="party-value">${money(p.entries.reduce((sum,r)=>sum+voteValue(r,r.chamber),0))}</span></button>`).join(''):(independentView?'<p>No matching independents.</p>':'<p>No matching parties.</p>');
  document.querySelectorAll('[data-party]').forEach(b=>b.onclick=()=>{partySelection=b.dataset.party;renderParties();saveLocation()});
  const party=parties.find(p=>p.id===partySelection);
  if(!party){$('#party-detail').innerHTML=independentView?'<h3>Choose an independent</h3><p>See their reported vote value.</p>':'<h3>Choose a party or group</h3><p>See the reported vote value for each district or region.</p>';return}
  let total=party.entries.reduce((sum,r)=>sum+r.votes,0), value=party.entries.reduce((sum,r)=>sum+voteValue(r,r.chamber),0);
  const missing=Object.values(results.houses).flatMap(h=>h.contests).filter(c=>c.unavailable).length;
  $('#party-detail').innerHTML=`<p class="eyebrow">${independentView?'INDEPENDENT':'PARTY / GROUP'}</p><h3>${esc(party.label)}</h3><p>${number(total)} reported first preference votes across ${number(party.entries.length)} district or region entries.</p><div class="stat"><small>INDICATIVE VALUE OF REPORTED VOTES</small><strong>${money(value)}</strong><small>Subject to final eligibility and expenditure limits</small></div>${missing?`<p>${number(missing)} electorate results unavailable and excluded from these totals.</p>`:''}${['assembly','council'].map(chamber=>{const entries=party.entries.filter(r=>r.chamber===chamber).sort((a,b)=>b.votes-a.votes||a.contest.localeCompare(b.contest));if(!entries.length)return '';return `<h4>${chamber==='assembly'?'Legislative Assembly districts':'Legislative Council regions'}</h4>${entries.map(r=>`<div class="row"><div class="rowtop"><span>${esc(r.contest)}</span><span>${money(voteValue(r,chamber))}</span></div><small>${number(r.votes)} votes &middot; ${r.percent.toFixed(1)}% of formal votes &middot; ${r.percent>=4?'4% threshold reached':'below 4% threshold'}${r.stale?' &middot; previous results':''}</small></div>`).join('')}`}).join('')}`;
}
document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{
  const chosen=button.dataset.view;activeView=chosen;
  document.querySelectorAll('[data-view]').forEach(b=>{const active=b===button;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
  $('#electorate-view').hidden=chosen!=='electorate';$('#party-view').hidden=chosen==='electorate';
  if(chosen!=='electorate'){ $('#party-search').value='';renderParties() }saveLocation();
}));
$('#party-search').addEventListener('input',renderParties);

function saveLocation(){
  const url=new URL(window.location.href);
  const partyView=activeView!=='electorate';
  for(const key of ['view','house','electorate','party'])url.searchParams.delete(key);
  if(partyView){url.searchParams.set('view',activeView);if(partyEntries().some(p=>p.id===partySelection&&p.independent===(activeView==='independent')))url.searchParams.set('party',partySelection)}
  else {url.searchParams.set('view','electorate');url.searchParams.set('house',house);if(selected)url.searchParams.set('electorate',selected)}
  if(url.href!==location.href)history.pushState(null,'',url);
}
function restoreLocation(){
  if(!results)return;
  const params=new URLSearchParams(location.search);activeView=['party','independent'].includes(params.get('view'))?params.get('view'):'electorate';const partyView=activeView!=='electorate';
  const requestedHouse=params.get('house');house=requestedHouse==='council'?'council':'assembly';
  const names=maps[house].features.map(f=>f.properties[house==='assembly'?'district_label':'region_label']);
  selected=names.find(n=>key(n)===key(params.get('electorate')||''))||'';
  partySelection=partyEntries().some(p=>p.id===params.get('party'))?params.get('party'):'';
  if(activeView==='party'&&partySelection.startsWith('candidate:'))activeView='independent';
  view={x:0,y:0,w:800,h:440};displayedView={...view};
  document.querySelectorAll('[data-house]').forEach(b=>b.classList.toggle('active',b.dataset.house===house));
  $('#maptitle').textContent=house==='assembly'?'Lower house districts':'Upper house regions';
  document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===activeView;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
  $('#electorate-view').hidden=partyView;$('#party-view').hidden=!partyView;
  $('#party-search').value='';draw();if(partyView)renderParties();
}
window.addEventListener('popstate',restoreLocation);
$('#home-link').addEventListener('click',e=>{if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();const url=new URL(location.href);url.search='';url.hash='';history.pushState(null,'',url);restoreLocation()});

async function init(){try{let [a,c,r]=await Promise.all(['data/state_assembly_2022.geojson','data/state_council_2022.geojson','data/results.json'].map(async u=>{let res=await fetch(u,{cache:'no-cache'});if(!res.ok)throw Error(u);return res.json()}));maps={assembly:a,council:c};results=r;$('#status').textContent=r.sample?'VEC test data':'Live progressive results';$('#updated').textContent='Updated '+new Date(r.generatedAt).toLocaleString('en-AU',{timeZone:'Australia/Melbourne',dateStyle:'medium',timeStyle:'short'})+' Melbourne time';renderSummary();restoreLocation()}catch(e){$('#status').textContent='Data unavailable';$('#updated').textContent='Check back later';$('#detail').textContent='Unable to load the map or results. Serve this site over HTTP and check the data files.';$('#summary-note').textContent='Summary unavailable: unable to load results.';console.error(e)}}init();
