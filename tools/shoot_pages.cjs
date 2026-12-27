// Photographs every page and window over the game in the browser preview and lists text that is cut off, spills out or overlaps.
// npx vite --port 5199, then: NODE_PATH=$(npm root -g) node tools/shoot_pages.cjs <out folder> [name pattern]
// Known false alarms: ov-f2*, ov-atlas, ov-level*, wishlist tabs (text that ends in ...), poe1-maps and challenges (closed folds).
// For Tiers, first make public/_tiers.json (core/examples/tierdump.rs).
const {chromium}=require('playwright');const fs=require('fs');
const [,,out,filter]=process.argv;fs.mkdirSync(out,{recursive:true});
const A='http://localhost:5199/preview-app.html?',L=[];
const p1='home profiles presets themes tiers prices edits batch compare build wishlist tests gear craft atlas maps searches runs challenges play pricecheck wealth bulk resell agents settings help'.split(' ');
const p2='home tiers prices edits build wishlist tests craft searches runs challenges play pricecheck wealth bulk resell unsold flip agents health settings'.split(' ');
for(const [g,ps] of [['poe1',p1],['poe2',p2]])for(const p of ps)L.push([g+'-'+p,A+`game=${g}&guides&gold=on&page=${p=='build'?'guide':p}`,1240,1100]);
L.push(['poe2-gold',A+'game=poe2&gold=on&page=tiers',1700,1500,async p=>{await p.locator('.tiers-sec',{hasText:/^Gold$/}).click()}]);
L.push(['poe2-gold-s',A+'game=poe2&gold=on&page=tiers',1000,1500,async p=>{await p.locator('.tiers-sec',{hasText:/^Gold$/}).click()}]);
for(const s of ['League and prices','Trading','Maps and area','Map tracker','Phone','Looks','Voice','AI (optional)'])L.push(['set-'+s.split(' ')[0],A+'game=poe2&page=settings',1240,1000,async p=>{await p.locator('.content button',{hasText:s}).first().click()}]);
L.push(['poe2-buildwide',A+'game=poe2&guides&page=guide',1900,1300],['poe1-buildwide',A+'game=poe1&guides&page=guide',1900,1300],['poe2-now',A+'game=poe2&guides&page=guide',1240,1100,async p=>{await p.locator('.mb-pages button').first().click()}],['poe2-pob',A+'game=poe2&guides&page=guide',1240,1100,async p=>{await p.locator('.mb-pages button').last().click()}],['setup',A+'setup',1240,900]);
for(const [k,w,h,x] of [['level',380,440],['tracker',280,360],['searches',320,380],['sheet',900,600],['notes',360,420],['splits',250,350],['challenges',300,460],['next',380,560],['shoptab',430,760],['voice',560,190],['merc',380,600],['choice',380,480],['pricesearch',860,520]])L.push(['ov-'+k,A+'play='+k+'&game=poe2',w+20,h+20]);
L.push(['zz-gear',A+'build=real&game=poe2',1500,2600],['zz-gearn',A+'build=real&game=poe2',780,2600]);
L.push(['ov-level1',A+'play=level',400,460],['ov-build',A+'build',780,900],['ov-build2',A+'build&game=poe2',780,900],['ov-buildreal',A+'build=real',780,900],['ov-atlas',A+'atlas-window',780,820],['ov-runes',A+'runeshape',1300,800],['ov-exch',A+'exchangehelp',1920,1080],
 ['ov-f2',A.replace('preview-app.html?','preview-qm.html'),344,700],['ov-f2show',A.replace('preview-app.html?','preview-qm.html?state=show'),344,700],['ov-trade',A.replace('preview-app.html?','preview.html'),700,900],['ov-trade2',A.replace('preview-app.html?','preview.html?poe2'),700,900]);
const audit=()=>{const o=[];const nm=e=>e.tagName.toLowerCase()+'.'+String(e.className?.baseVal??e.className).trim().replace(/\s+/g,'.');
 const vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>1&&r.height>1&&c.visibility!='hidden'&&c.opacity!='0'};
 const t=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(!n.textContent.trim())continue;const e=n.parentElement;if(!e||!vis(e)||e.closest('svg,option,select,dialog:not([open]),.sr'))continue;const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects())if(b.width>2&&b.height>2)t.push([b,e,n.textContent.trim().slice(0,30)]);}
 // text spilling out of a clipping or bordered ancestor
 for(const [b,e,s] of t){let a=e,hop=0;while(a&&a!==document.body&&hop++<8){const c=getComputedStyle(a),r=a.getBoundingClientRect();const ell=c.textOverflow=='ellipsis'||c.webkitLineClamp!='none';if(ell)break;
  if((c.overflowX=='hidden'||c.overflowX=='clip')&&(b.right>r.right+2||b.left<r.left-2)){o.push('CUT '+nm(a)+' < '+nm(e)+' "'+s+'"');break}
  if((c.overflowY=='hidden')&&b.bottom>r.bottom+4&&b.top<r.bottom-2){o.push('CUTV '+nm(a)+' < '+nm(e)+' "'+s+'"');break}
  if((parseFloat(c.borderRightWidth)>0||a.tagName=='BUTTON')&&(b.right>r.right+1||b.bottom>r.bottom+3)&&c.overflowX=='visible'){o.push('SPILL '+nm(a)+' < '+nm(e)+' "'+s+'"');break}
  if(c.overflowX=='auto'||c.overflowX=='scroll'||c.overflowY=='auto'||c.position=='fixed')break;a=a.parentElement}}
 for(let i=0;i<t.length;i++)for(let j=i+1;j<Math.min(t.length,i+60);j++){const a=t[i][0],b=t[j][0];if(t[i][1]===t[j][1])continue;const x=Math.min(a.right,b.right)-Math.max(a.left,b.left),y=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(x>3&&y>6){const m=document.elementFromPoint((Math.max(a.left,b.left)+x/2),(Math.max(a.top,b.top)+y/2));if(m&&!t[i][1].closest('[class*=pop],[class*=menu]'))o.push('OVER '+nm(t[i][1])+' "'+t[i][2]+'" x '+nm(t[j][1])+' "'+t[j][2]+'"')}}
 document.querySelectorAll('*').forEach(e=>{const c=getComputedStyle(e);if((c.overflowX=='auto'||c.overflowX=='scroll')&&e.scrollWidth>e.clientWidth+3&&e.clientWidth>40&&vis(e)&&!/^(PRE|CODE|TEXTAREA)$/.test(e.tagName))o.push('HSCROLL '+nm(e)+' '+e.scrollWidth+'>'+e.clientWidth)});
 return [...new Set(o)]};
(async()=>{const b=await chromium.launch();const rep={};const q=L.filter(l=>!filter||new RegExp(filter).test(l[0]));
const work=async()=>{while(q.length){const [n,u,w,h,act]=q.shift();const c=await b.newContext({viewport:{width:w,height:h}});const p=await c.newPage();const er=[];p.on('pageerror',e=>er.push('ERR '+e.message.slice(0,120)));
 await p.route(u=>!/localhost/.test(u.href),r=>r.abort());
 try{await p.goto(u);await p.waitForTimeout(3000);await p.addStyleTag({content:'body{letter-spacing:.02em}'});if(act){await act(p);await p.waitForTimeout(900)}await p.evaluate(()=>document.querySelectorAll('img').forEach(i=>{if(!i.naturalWidth)i.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" rx="1.5" fill="#2c3642"/></svg>')}));await p.waitForTimeout(300);
 rep[n]=[...er,...await p.evaluate(audit)];
 const H=await p.evaluate(()=>Math.min(4000,document.documentElement.scrollHeight));if(H>h&&!n.startsWith('ov-'))await p.setViewportSize({width:w,height:H});await p.waitForTimeout(150);await p.screenshot({path:`${out}/${n}.png`});}catch(e){rep[n]=['FAIL '+e.message.slice(0,150)]}await c.close();}};
await Promise.all([1,2,3,4].map(work));await b.close();fs.writeFileSync(out+'/report.json',JSON.stringify(rep,null,1));let k=0;for(const n of Object.keys(rep).sort())if(rep[n].length){k+=rep[n].length;console.log('# '+n+' '+rep[n].length);rep[n].slice(0,9).forEach(x=>console.log('  '+x.slice(0,200)))}console.log('TOTAL',k,'of',Object.keys(rep).length,'screens')})()
