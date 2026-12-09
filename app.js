"use strict";
/* ---------- Data ---------- */
const GENRES=["Fantasy","Sci-Fi","Classic","Fiction","Non-Fiction","Mystery","Thriller","Romance","Self-Help","Science","Dystopian","Contemporary","Biography","History","Other","Crafts","Language Learning","Graphic Novel","Cycling"];
const STATUSES=[["","Not set"],["Read","Read"],["Reading","Reading"],["Unread","Unread"],["DNF","Did not finish"]];
const ROUND_SIZE=20;
/* How each bookcase is laid out, so a shelf number can be described in words. */
const LAYOUT={   // cols: shelves per row; grid: shelf numbers in reading order; top: something sitting on top
 "Living Room|Bookcase A":{cols:1,top:"Sitting on top",grid:[1,2,3,4,5,6],hint:{1:"topmost shelf",6:"bottom shelf"}},
 "Bedroom|Bookcase C":{cols:2,grid:[1,3,2,4],hint:{1:"top left",2:"bottom left",3:"top right",4:"bottom right"}},
 "Office|Bookcase E":{cols:1,grid:[1],hint:{1:"the only shelf"}}};

/* ---------- Helpers ---------- */
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const norm=s=>String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[\u2018\u2019]/g,"'");
const isNum=v=>/^\d+$/.test(String(v));
const niceDate=d=>{const x=new Date(d+"T00:00:00");return isNaN(x)?(d||"Not recorded"):x.toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"})};
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const plural=(n,w)=>n+" "+w+(n===1?"":"s");

/* ---------- GitHub storage ---------- */
/* The catalogue is catalogue.json in this repository. Anyone can read it; saving needs an admin token. */
const FILE="catalogue.json",TOKEN_KEY="hl-token",REPO_KEY="hl-repo";
const admin={on:false};
const token=()=>localStorage.getItem(TOKEN_KEY)||"";
const repoPath=()=>{
 const host=location.hostname;
 if(host.endsWith(".github.io"))return host.split(".")[0]+"/"+(location.pathname.split("/")[1]||host);
 return localStorage.getItem(REPO_KEY)||""};

async function github(path,options={}){
 const res=await fetch("https://api.github.com/repos/"+repoPath()+path,
  {...options,headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token(),"Content-Type":"application/json"}});
 if(!res.ok)throw Object.assign(new Error("GitHub "+res.status),{status:res.status});
 return res.json()}
const decode=b64=>new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g,"")),c=>c.charCodeAt(0)));
const encode=text=>{const bytes=new TextEncoder().encode(text);let bin="";for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(bin)};
const serialise=list=>"[\n"+list.map(r=>JSON.stringify(r)).join(",\n")+"\n]\n";

async function readFile(){
 const file=await github("/contents/"+FILE+"?t="+Date.now());
 return{sha:file.sha,list:JSON.parse(decode(file.content))}}

/* Read the latest file, apply one change, write it back. Retries once if someone saved in between. */
async function commit(change,message){
 for(let attempt=0;;attempt++){
  const{sha,list}=await readFile(),next=change(list);
  try{await github("/contents/"+FILE,{method:"PUT",body:JSON.stringify({message,content:encode(serialise(next)),sha})});records=next;return next}
  catch(e){if(e.status!==409||attempt)throw e}}}

async function loadRecords(){
 if(token()&&repoPath()){try{const{list}=await readFile();admin.on=true;return list}catch{admin.on=false}}
 const res=await fetch(FILE+"?t="+Date.now());
 if(!res.ok)throw new Error("Could not load "+FILE);
 return res.json()}

/* ---------- State ---------- */
let records=[];                                  // the catalogue: one object per book, in shelf order
const triviaByTitle=new Map();
const ui={query:"",room:null,group:null,order:"az"};
let books=[],byId=new Map(),groups=[],groupIndex=new Map(),rooms=[],shelfCounts=new Map(),authors=[],genres=[];

/* Derive everything the views need from the records. */
function rebuild(){
 const seen=new Map();
 books=records.map((r,i)=>{
  const o={...r,i};
  o.s=isNum(o.s)?+o.s:(o.s||0);o.rt=+o.rt||0;
  o.key=o.r+"|"+o.c+"|"+o.s;
  o.haystack=norm([o.t,o.a,o.g,o.n,o.st].join(" "));
  o.sortKey=o.t==="Unknown title"?"\uffff":norm(o.t).replace(/^(the|a|an) /,"").replace(/^[^a-z0-9]+/,"");
  o.pos=(seen.get(o.key)||0)+1;seen.set(o.key,o.pos);
  return o});
 byId=new Map(books.map(o=>[o.id,o]));
 const shelfNo=k=>{const s=k.split("|")[2];return isNum(s)?+s:0};
 groups=[...seen.keys()].sort((x,y)=>{const a=x.split("|"),b=y.split("|");return a[0].localeCompare(b[0])||a[1].localeCompare(b[1])||shelfNo(x)-shelfNo(y)});
 groupIndex=new Map(groups.map((k,i)=>[k,i]));
 rooms=[...new Set(books.map(b=>b.r).filter(Boolean))];
 shelfCounts=new Map();books.forEach(b=>shelfCounts.set(b.key,(shelfCounts.get(b.key)||0)+1));
 authors=[...new Set(books.map(b=>b.a).filter(Boolean))];
 genres=[...new Set(books.map(b=>b.g).filter(Boolean))];
 if(ui.room&&!rooms.includes(ui.room))ui.room=null;
 if(ui.group&&!groupIndex.has(ui.group))ui.group=null;
 const fill=(id,vals)=>{$(id).replaceChildren(...[...new Set(vals.filter(Boolean))].sort().map(v=>Object.assign(el("option"),{value:v})))};
 fill("dl-genre",GENRES.concat(genres));fill("dl-room",books.map(b=>b.r));fill("dl-case",books.map(b=>b.c));
 renderNav();renderList();renderStats()}

/* Bright, clearly different shelf colours; dark text keeps them readable */
const PALETTE=["#ff855d","#3cc4b7","#f4b942","#6eb7e8","#f48fb1","#3fbcf0","#4fd18b","#5a96f0","#ffd23f","#9bd6c1","#2fc4b2","#ffb88a"];
const colour=k=>PALETTE[(groupIndex.get(k)||0)%PALETTE.length];
const shelfName=s=>isNum(s)?"shelf "+s:String(s).toLowerCase();
const capital=t=>t.charAt(0).toUpperCase()+t.slice(1);
const shelfText=b=>{if(!isNum(b.s))return b.s||"Not set";const hint=((LAYOUT[b.r+"|"+b.c]||{}).hint||{})[b.s];return hint?b.s+" ("+hint+")":b.s+", counting from the top"};
function spine(b){
 const s=el("span","spine"),n=el("b",isNum(b.s)?"":"wide",isNum(b.s)?(b.s||"?"):"Top");
 s.style.setProperty("--c",colour(b.key));s.append(n,el("small",null,"shelf"));return s}

/* ---------- Books tab ---------- */
const inferLayout=(room,name)=>{
 const ss=groups.filter(k=>k.startsWith(room+"|"+name+"|")).map(k=>k.split("|")[2]);
 return{cols:1,top:ss.find(x=>!isNum(x)),grid:ss.filter(isNum).map(Number).sort((x,y)=>x-y)}};

/* One clickable bookcase: each shelf is a coloured block showing how many books it holds. */
function bookcase(room,name){
 const spec=LAYOUT[room+"|"+name]||inferLayout(room,name);
 const shelfButton=s=>{
  const key=room+"|"+name+"|"+s,n=shelfCounts.get(key)||0,b=el("button","shelf");
  b.dataset.group=key;b.setAttribute("aria-pressed",key===ui.group);b.style.setProperty("--c",colour(key));
  b.setAttribute("aria-label",capital(shelfName(s))+", "+plural(n,"book"));
  b.append(el("b",null,isNum(s)?s:"Top"),el("span",null,plural(n,"book")));return b};
 const frame=el("div","frame");frame.dataset.cols=spec.cols;frame.style.setProperty("--cols",spec.cols);
 frame.append(...spec.grid.map(shelfButton));
 const box=el("div","case");
 if(spec.top){const t=shelfButton(spec.top);t.classList.add("topper");box.appendChild(t)}
 box.append(frame,el("div","case-name",name));return box}

function renderNav(){
 const chip=(attr,value,label,on)=>{const c=el("button","chip",label);c.dataset[attr]=value||"";c.setAttribute("aria-pressed",on);return c};
 $("rooms").replaceChildren(chip("room",null,"All rooms",!ui.room),
  ...rooms.map(r=>chip("room",r,r+" ("+books.filter(b=>b.r===r).length+")",r===ui.room)));
 $("shelves").hidden=$("diagram").hidden=!ui.room;
 if(!ui.room)return;
 const keys=groups.filter(k=>k.startsWith(ui.room+"|")),cases=[...new Set(keys.map(k=>k.split("|")[1]))];
 $("shelves").replaceChildren(chip("group",null,"All shelves",!ui.group),...keys.map(k=>{
  const p=k.split("|");return chip("group",k,(cases.length>1?p[1].replace(/^Bookcase /,"")+", ":"")+capital(shelfName(p[2])),k===ui.group)}));
 $("diagram").replaceChildren(...cases.map(c=>bookcase(ui.room,c)))}

function renderList(){
 const words=norm(ui.query).split(/\s+/).filter(Boolean);
 const found=books.filter(b=>(!ui.room||b.r===ui.room)&&(!ui.group||b.key===ui.group)&&words.every(w=>b.haystack.includes(w)));
 found.sort(ui.order==="az"?(x,y)=>x.sortKey<y.sortKey?-1:x.sortKey>y.sortKey?1:0
  :(x,y)=>groupIndex.get(x.key)-groupIndex.get(y.key)||x.i-y.i);
 const counts=new Map();found.forEach(b=>counts.set(b.key,(counts.get(b.key)||0)+1));
 const frag=document.createDocumentFragment();let last=null;
 for(const b of found){
  if(ui.order==="shelf"&&b.key!==last){last=b.key;frag.appendChild(el("li","group",b.r+", "+b.c+", "+shelfName(b.s)+" ("+counts.get(b.key)+")"))}
  const li=el("li","row"),text=el("div");
  li.dataset.id=b.id;li.tabIndex=0;li.setAttribute("role","button");
  text.appendChild(el("div","title",b.t));
  if(b.a)text.appendChild(el("div",null,b.a));
  text.appendChild(el("div","muted small",[b.r,b.c].filter(Boolean).join(", ")));
  if(b.st)text.appendChild(el("div","muted small",b.st+(b.rt?", "+b.rt+" of 5":"")));
  li.append(spine(b),text);frag.appendChild(li)}
 $("list").replaceChildren(frag);
 $("count").textContent=(ui.query.trim()||ui.room||ui.group)?found.length+" of "+books.length+" books":books.length+" books";
 const empty=$("empty");empty.hidden=found.length>0;
 if(!found.length)empty.textContent="No books match \u201c"+ui.query.trim()+"\u201d. Try just a surname or fewer words."}

/* ---------- Analytics tab ---------- */
function renderStats(){
 const total=books.length,count={Read:0,Reading:0,Unread:0,DNF:0,"":0};
 books.forEach(b=>count[b.st in count?b.st:""]++);
 const pct=n=>n>0&&n/total<.005?"<1%":Math.round(n/total*100)+"%";
 const rows=[["Read","Read","#218288"],["Reading","Reading now","#c7a685"],["Unread","Unread","#ff6634"],["DNF","Did not finish","#9aa6a3"],["","Not recorded yet","var(--line)"]];
 const head=el("div","total");head.append(el("b",null,total),el("span","muted",total===1?"book in the library":"books in the library"));
 const figs=el("div","figs");
 for(const k of ["Read","Unread"]){const f=el("div","fig");f.append(el("b",null,pct(count[k])),el("span","muted small",k+" ("+plural(count[k],"book")+")"));figs.appendChild(f)}
 const bar=el("div","stack");bar.setAttribute("role","img");bar.setAttribute("aria-label",rows.map(r=>r[1]+" "+pct(count[r[0]])).join(", "));
 const legend=el("ul","legend");
 for(const [k,label,color] of rows){
  if(count[k]){const seg=el("i");seg.style.cssText="width:"+count[k]/total*100+"%;background:"+color;bar.appendChild(seg)}
  const li=el("li"),dot=el("i");dot.style.background=color;
  li.append(dot,el("span",null,label),el("b",null,count[k]+" ("+pct(count[k])+")"));legend.appendChild(li)}
 const parts=[head,figs,bar,legend];
 $("stats").replaceChildren(...parts)}

/* ---------- Details and editing ---------- */
const dlg=$("dlg");

const field=(label,control)=>{const l=el("label","field");l.append(el("span",null,label),control);return l};
const input=(type,value,list)=>{const e=el("input");e.type=type;e.value=value==null?"":value;if(list)e.setAttribute("list",list);return e};
const select=(opts,value)=>{const e=el("select");opts.forEach(([v,t])=>e.appendChild(Object.assign(el("option",null,t),{value:v})));e.value=String(value);return e};
const pair=(x,y)=>{const g=el("div","pair");g.append(x,y);return g};

/* Runs a save/delete, disabling the buttons meanwhile and reporting problems in `msg`. */
async function attempt(msg,buttons,working,task){
 buttons.forEach(x=>x.disabled=true);msg.textContent=working;
 try{await task();return true}
 catch(e){
  buttons.forEach(x=>x.disabled=false);
  msg.textContent=e&&(e.status===401||e.status===403)?"Your admin sign-in no longer works. Tap Admin to sign in again.":"Couldn\u2019t save. Check your connection and try again.";
  return false}}

function showBook(id,editing){
 const b=byId.get(id);
 const title=el("div"),h=el("h2",null,b.t);h.id="dlg-title";title.appendChild(h);
 if(b.a)title.appendChild(el("div",null,b.a));
 const head=el("div","dhead");head.append(spine(b),title);
 dlg.replaceChildren(head,editing?editForm(b):details(b));
 if(!dlg.open)dlg.showModal()}

function details(b){
 const sameShelf=books.filter(o=>o.key===b.key).length;
 const stars=b.rt?"\u2605".repeat(b.rt)+"\u2606".repeat(5-b.rt)+" ("+b.rt+" of 5)":"Not rated yet";
 const rows=[["Genre",b.g||"Not set"],["Read status",b.st||"Not recorded yet"],["Rating",stars],["Room",b.r||"Not set"],["Bookcase",b.c||"Not set"],
  ["Shelf",shelfText(b)],["Place on shelf",b.p?"About "+b.pos+" of "+sameShelf+" from the left":"Not recorded"],["Date added",niceDate(b.d)],["Notes",b.n||"None"]];
 const dl=el("dl");rows.forEach(([k,v])=>dl.append(el("dt",null,k),el("dd",null,v)));
 const acts=el("div","acts"),close=el("button","btn","Close");
 close.onclick=()=>dlg.close();
 if(admin.on){const edit=el("button","btn primary","Edit details");edit.onclick=()=>showBook(b.id,true);acts.appendChild(edit)}
 acts.appendChild(close);
 const wrap=el("div");wrap.append(dl,acts);return wrap}

const BIN='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5"/></svg>';
const nextId=list=>list.reduce((max,r)=>Math.max(max,r.id),0)+1;

/* The form for editing a book, or for adding one when b.isNew is set. */
function editForm(b){
 const f={t:input("text",b.t),a:input("text",b.a),g:input("text",b.g,"dl-genre"),r:input("text",b.r,"dl-room"),c:input("text",b.c,"dl-case"),
  s:input("text",b.s||""),st:select(STATUSES,b.st),rt:select([[0,"Not rated"],...[1,2,3,4,5].map(n=>[n,n+(n===1?" star":" stars")])],b.rt),
  d:input("date",/^\d{4}-\d\d-\d\d$/.test(b.d)?b.d:""),n:Object.assign(el("textarea"),{rows:3,value:b.n||""})};
 const msg=el("div","msg");msg.setAttribute("role","status");
 const save=el("button","btn primary",b.isNew?"Add book":"Save changes"),cancel=el("button","btn","Cancel");
 const del=el("button","bin");del.innerHTML=BIN;del.title="Delete book";del.setAttribute("aria-label","Delete book");
 const all=[save,cancel,del];let armed=false;
 cancel.onclick=()=>b.isNew?dlg.close():showBook(b.id);

 save.onclick=async()=>{
  if(!f.t.value.trim()){msg.textContent="Please enter a title.";return}
  const shelf=f.s.value.trim();
  const rec={t:f.t.value.trim(),a:f.a.value.trim(),g:f.g.value.trim(),r:f.r.value.trim(),c:f.c.value.trim(),
   s:isNum(shelf)?+shelf:shelf,n:f.n.value.trim(),st:f.st.value,rt:+f.rt.value,d:f.d.value};
  let id=b.id;
  const ok=await attempt(msg,all,"Saving\u2026",()=>commit(list=>{
   if(b.isNew){id=nextId(list);return list.concat({id,...rec,p:0})}
   return list.map(r=>r.id!==b.id?r:{...r,...rec,p:r.r===rec.r&&r.c===rec.c&&r.s===rec.s?r.p:0})},
   b.isNew?"Add a book":"Edit a book"));
  if(ok){rebuild();showBook(id)}};

 del.onclick=async()=>{
  if(!armed){armed=true;del.classList.add("armed");del.setAttribute("aria-label","Tap again to confirm delete");
   msg.textContent="Tap the bin again to delete this book. Use this when it is sold or given away.";return}
  const ok=await attempt(msg,all,"Deleting\u2026",()=>commit(list=>list.filter(r=>r.id!==b.id),"Delete a book"));
  if(ok){rebuild();dlg.close()}
  else{armed=false;del.classList.remove("armed");del.setAttribute("aria-label","Delete book")}};

 const acts=el("div","acts"),form=el("div");acts.append(save,cancel);
 form.append(field("Title",f.t),field("Author",f.a),field("Genre",f.g),pair(field("Read status",f.st),field("Rating",f.rt)),field("Room",f.r),
  pair(field("Bookcase",f.c),field("Shelf (a number, or \u201cSitting on top\u201d)",f.s)),field("Date added",f.d),field("Notes",f.n),acts,msg,...(b.isNew?[]:[del]));
 return form}

/* Add a book: the form opens blank, pre-filled with the room and shelf currently selected. */
function showNew(){
 const p=ui.group?ui.group.split("|"):[ui.room||"","",""];
 const b={isNew:true,t:"",a:"",g:"",r:p[0],c:p[1],s:isNum(p[2])?+p[2]:p[2],n:"",st:"",rt:0,d:new Date().toISOString().slice(0,10)};
 const h=el("h2",null,"Add a book"),head=el("div","dhead");h.id="dlg-title";head.appendChild(h);
 dlg.replaceChildren(head,editForm(b));
 if(!dlg.open)dlg.showModal()}

/* ---------- Admin sign-in ---------- */
function updateAdminUI(){
 $("add").hidden=$("gr").hidden=!admin.on;
 $("admin").textContent=admin.on?"Sign out":"Admin"}

function showAdmin(){
 if(admin.on){localStorage.removeItem(TOKEN_KEY);admin.on=false;updateAdminUI();rebuild();return}
 const hosted=location.hostname.endsWith(".github.io");
 const tokenInput=input("password",""),repoInput=input("text",localStorage.getItem(REPO_KEY)||"");
 tokenInput.autocomplete="off";repoInput.placeholder="owner/repository";
 const msg=el("div","msg"),go=el("button","btn primary","Sign in"),cancel=el("button","btn","Cancel"),acts=el("div","acts");
 msg.setAttribute("role","status");cancel.onclick=()=>dlg.close();acts.append(go,cancel);
 go.onclick=async()=>{
  const t=tokenInput.value.trim();if(!t){msg.textContent="Please paste your token.";return}
  localStorage.setItem(TOKEN_KEY,t);if(!hosted)localStorage.setItem(REPO_KEY,repoInput.value.trim());
  go.disabled=true;msg.textContent="Checking\u2026";
  try{
   const info=await github("");if(!info.permissions||!info.permissions.push)throw new Error("read-only");
   records=(await readFile()).list;admin.on=true;updateAdminUI();dlg.close();rebuild()}
  catch{localStorage.removeItem(TOKEN_KEY);go.disabled=false;
   msg.textContent="That token didn\u2019t work for "+(repoPath()||"this repository")+". It needs Contents read and write access to it."}};
 dlg.replaceChildren(el("h2","question","Admin sign-in"),
  el("p","muted small","Paste a GitHub token with write access to this repository. It is kept only in this browser."),
  field("GitHub token",tokenInput),...(hosted?[]:[field("Repository",repoInput)]),acts,msg);
 if(!dlg.open)dlg.showModal()}

/* ---------- Quiz tab ---------- */
/* Unread books get "Who wrote...?"; books marked Read get trivia when we have it. */
function makeQuestion(b){
 const trivia=b.st==="Read"?triviaByTitle.get(norm(b.t)):null;
 if(trivia)return{book:b,text:trivia[1],answer:trivia[2],options:shuffle(trivia.slice(2))};
 const ask=(text,answer,pool)=>{const wrong=shuffle(pool.filter(v=>v!==answer)).slice(0,3);
  return wrong.length>2?{book:b,text,answer,options:shuffle([answer,...wrong])}:null};
 return (b.a&&ask("Who wrote \u201c"+b.t+"\u201d?",b.a,authors))||(b.g&&ask("Which genre is \u201c"+b.t+"\u201d filed under?",b.g,genres))||null}

let round={questions:[],index:0,score:0};
function startRound(){
 const questions=[];
 for(const b of shuffle(books)){
  if(b.t==="Unknown title")continue;
  const q=makeQuestion(b);if(q)questions.push(q);
  if(questions.length===ROUND_SIZE)break}
 round={questions,index:0,score:0};drawQuiz()}

const verdict=r=>r===1?"Congratulations, you are officially a book worm!":r>=.9?"Brilliant! Almost a perfect round. You are a true book worm in the making.":
 r>=.75?"Well read! You really know your shelves.":r>=.5?"Not bad! A few more chapters and you will be there.":
 r>=.25?"Keep turning the pages. Your library still has plenty to teach you.":"Time to dust off the bookshelf. Have another go!";

function drawQuiz(){
 const n=round.questions.length,card=el("div","card");
 if(!n){$("quiz").replaceChildren(el("p","empty","No questions available. Add some books on the Books tab and they will appear here."));return}
 if(round.index>=n){
  const again=el("button","next","Play again");again.onclick=startRound;
  card.append(el("h2","question",round.score+"/"+n),el("p",null,verdict(round.score/n)),again);
  $("quiz").replaceChildren(card);return}
 const q=round.questions[round.index];
 const meta=el("div","qmeta");meta.append(el("span",null,"Question "+(round.index+1)+" of "+n),el("span",null,"Score "+round.score));
 const choices=el("div");choices.setAttribute("role","group");choices.setAttribute("aria-label","Answers");
 const feedback=el("div","feedback");feedback.setAttribute("role","status");
 const next=el("button","next",round.index===n-1?"See results":"Next question");
 next.onclick=()=>{round.index++;drawQuiz();scrollTo(0,0)};
 const buttons=q.options.map(text=>{
  const b=el("button","option",text);b.dataset.value=text;
  b.onclick=()=>{
   buttons.forEach(x=>{x.disabled=true;if(x.dataset.value===q.answer){x.classList.add("right");x.textContent="\u2713 "+q.answer}});
   if(text===q.answer){round.score++;feedback.textContent="Correct!"}
   else{b.classList.add("wrong");b.textContent="\u2717 "+text;feedback.textContent="Not quite. The answer is "+q.answer+"."}
   const book=q.book;feedback.append(" ("+book.t+", "+[book.r,book.c].filter(Boolean).join(", ")+")");
   if(book.st!=="Read"&&triviaByTitle.has(norm(book.t)))feedback.append(" Mark it as Read to unlock a trivia question about this book.");
   next.focus()};
  choices.appendChild(b);return b});
 card.append(meta,el("h2","question",q.text),choices,feedback,next);
 $("quiz").replaceChildren(card)}

/* ---------- Goodreads import ---------- */
/* Matches Goodreads rows to catalogue books by title (and author), then updates read status and stars. */
const SHELF_STATUS={"read":"Read","currently-reading":"Reading","to-read":"Unread","dnf":"DNF","did-not-finish":"DNF"};

function parseCsv(text){
 const rows=[];let row=[],cell="",quoted=false;text=text.replace(/^\uFEFF/,"");
 for(let i=0;i<text.length;i++){const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else quoted=false}else cell+=c}
  else if(c==='"')quoted=true;
  else if(c===","){row.push(cell);cell=""}
  else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(cell);rows.push(row);row=[];cell=""}
  else cell+=c}
 if(cell!==""||row.length){row.push(cell);rows.push(row)}
 return rows}

const titleKey=t=>norm(t).replace(/\(.*?\)/g,"").split(":")[0].replace(/&/g,"and").replace(/[^a-z0-9]+/g," ").trim().replace(/^(the|a|an) /,"");
const lastName=a=>norm(a).replace(/[^a-z\s]/g," ").trim().split(/\s+/).pop()||"";

function planImport(rows){
 const head=rows[0].map(h=>h.trim()),[cT,cA,cR,cS]=["Title","Author","My Rating","Exclusive Shelf"].map(n=>head.indexOf(n));
 if(Math.min(cT,cA,cR,cS)<0)return null;
 const byKey=new Map();
 books.forEach(b=>{const k=titleKey(b.t);if(k&&b.t!=="Unknown title")byKey.set(k,[...(byKey.get(k)||[]),b])});
 const authorOk=(b,a)=>!b.a||!a||norm(b.a).includes(lastName(a));
 const plan={total:0,matched:0,same:0,changes:[],unmatched:[]};
 for(const r of rows.slice(1)){
  if(!r[cT])continue;plan.total++;
  const k=titleKey(r[cT]);let hits=(byKey.get(k)||[]).filter(b=>authorOk(b,r[cA]));
  if(!hits.length&&k.length>=6)hits=books.filter(b=>{const bk=titleKey(b.t);return bk.length>=6&&b.a&&(bk.startsWith(k)||k.startsWith(bk))&&authorOk(b,r[cA])});
  if(!hits.length){plan.unmatched.push(r[cT]);continue}
  const status=SHELF_STATUS[(r[cS]||"").trim().toLowerCase()],stars=+r[cR]||0;
  for(const b of hits){
   plan.matched++;
   const st=status&&status!==b.st&&!(status==="Unread"&&b.st)?status:b.st,rt=stars&&stars!==b.rt?stars:b.rt;
   if(st===b.st&&rt===b.rt)plan.same++;else plan.changes.push({b,st,rt})}}
 return plan}

function showImportPlan(plan){
 const out=$("gr-out");out.replaceChildren();
 if(!plan){out.textContent="That doesn\u2019t look like a Goodreads export. Please upload the CSV from Export Library on Goodreads.";return}
 const n=plan.changes.length;
 out.append(el("p",null,plural(plan.total,"book")+" in the Goodreads file. "+plan.matched+" match your catalogue ("+n+" will change, "+plan.same+" already up to date). "+plan.unmatched.length+" aren\u2019t in the catalogue."));
 if(n){
  const list=el("ul","legend");
  plan.changes.slice(0,8).forEach(c=>{const li=el("li");li.append(el("span",null,c.b.t),el("b",null,(c.st||"Not set")+(c.rt?", "+c.rt+" of 5":"")));list.appendChild(li)});
  out.appendChild(list);
  if(n>8)out.appendChild(el("p","muted small","\u2026and "+(n-8)+" more."));
  const note=el("p","msg"),go=el("button","btn primary","Apply "+plural(n,"update")),no=el("button","btn","Cancel"),acts=el("div","acts");
  acts.append(go,no);out.append(acts,note);
  no.onclick=()=>out.replaceChildren();
  go.onclick=async()=>{
   const byRow=new Map(plan.changes.map(c=>[c.b.id,c]));
   const ok=await attempt(note,[go,no],"Updating\u2026",()=>commit(list=>list.map(r=>{const c=byRow.get(r.id);return c?{...r,st:c.st,rt:c.rt}:r}),"Import Goodreads status and ratings"));
   if(ok){rebuild();out.replaceChildren(el("p",null,"Done. "+plural(n,"book")+" updated."))}}}
 if(plan.unmatched.length){
  const d=el("details"),ul=el("ul","legend");d.appendChild(el("summary",null,"Not found in the catalogue"));
  plan.unmatched.slice(0,30).forEach(t=>{const li=el("li");li.appendChild(el("span",null,t));ul.appendChild(li)});
  d.appendChild(ul);if(plan.unmatched.length>30)d.appendChild(el("p","muted small","\u2026and "+(plan.unmatched.length-30)+" more."));
  out.appendChild(d)}}

$("gr-file").addEventListener("change",async e=>{
 const file=e.target.files[0];e.target.value="";if(!file)return;
 $("gr-out").textContent="Reading the file\u2026";
 try{showImportPlan(planImport(parseCsv(await file.text())))}
 catch{$("gr-out").textContent="Couldn\u2019t read that file. Please upload the CSV from Export Library on Goodreads."}});

/* ---------- Backup export ---------- */
const CSV_COLUMNS=[["Title","t"],["Author","a"],["Genre","g"],["Read status","st"],["Star rating","rt"],["Date added","d"],["Room","r"],["Bookcase","c"],["Shelf","s"],["Notes","n"]];
function toCsv(){
 const cell=v=>{v=v==null||v===0?"":String(v);if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
 const ordered=books.slice().sort((x,y)=>groupIndex.get(x.key)-groupIndex.get(y.key)||x.i-y.i);
 const rows=[CSV_COLUMNS.map(c=>c[0]),...ordered.map(b=>CSV_COLUMNS.map(c=>b[c[1]]))];
 return "\uFEFF"+rows.map(r=>r.map(cell).join(",")).join("\r\n")}

/* ---------- Backup download ---------- */
function downloadCsv(){
 const url=URL.createObjectURL(new Blob([toCsv()],{type:"text/csv;charset=utf-8"}));
 const link=Object.assign(document.createElement("a"),{href:url,download:"home-library-"+new Date().toISOString().slice(0,10)+".csv"});
 document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url)}

/* ---------- Wiring ---------- */
const tabButtons=()=>[...document.querySelectorAll("#tabs [role=tab]")];
function showTab(name){
 for(const t of tabButtons()){const on=t.id==="t-"+name;t.setAttribute("aria-selected",on);$(t.getAttribute("aria-controls")).hidden=!on}
 $("foot").hidden=name!=="stats";
 if(name==="quiz")startRound();
 scrollTo(0,0)}
$("tabs").addEventListener("click",e=>{const t=e.target.closest("[role=tab]");if(t)showTab(t.id.slice(2))});
$("tabs").addEventListener("keydown",e=>{
 const tabs=tabButtons(),i=tabs.indexOf(document.activeElement);
 if(i<0||!["ArrowLeft","ArrowRight"].includes(e.key))return;
 const next=tabs[(i+(e.key==="ArrowRight"?1:tabs.length-1))%tabs.length];next.focus();showTab(next.id.slice(2))});

$("q").addEventListener("input",e=>{ui.query=e.target.value;renderList()});
$("rooms").addEventListener("click",e=>{const c=e.target.closest(".chip");if(c){ui.room=c.dataset.room||null;ui.group=null;renderNav();renderList()}});
const pickShelf=e=>{
 const c=e.target.closest("[data-group]");if(!c)return;
 const key=c.dataset.group;ui.group=key&&key!==ui.group?key:null;renderNav();renderList();
 if(c.closest("#diagram"))document.querySelector(".meta").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"})};
$("shelves").addEventListener("click",pickShelf);$("diagram").addEventListener("click",pickShelf);
document.querySelector(".seg").addEventListener("click",e=>{
 const b=e.target.closest("[data-order]");if(!b)return;ui.order=b.dataset.order;
 document.querySelectorAll(".seg button").forEach(x=>x.setAttribute("aria-pressed",x===b));renderList()});
$("list").addEventListener("click",e=>{const r=e.target.closest(".row");if(r)showBook(+r.dataset.id)});
$("list").addEventListener("keydown",e=>{const r=e.target.closest(".row");if(r&&(e.key==="Enter"||e.key===" ")){e.preventDefault();showBook(+r.dataset.id)}});
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
$("add").onclick=showNew;$("admin").onclick=showAdmin;$("export").onclick=downloadCsv;

/* ---------- Start ---------- */
(async()=>{
 try{
  const[list,trivia]=await Promise.all([loadRecords(),fetch("trivia.json").then(r=>r.json())]);
  records=list;trivia.forEach(r=>triviaByTitle.set(norm(r[0]),r))}
 catch{$("sync").textContent="Couldn\u2019t load the catalogue. Please refresh the page.";return}
 updateAdminUI();rebuild()})();
