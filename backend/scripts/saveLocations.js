// node ap.js        shows what would change
// node ap.js save   saves it
const d=require('/tmp/locations.json');const {db}=require('/opt/render/project/src/backend/firebase');
const X={"Elske":[41.88444,-87.66122],"The Dearborn":[41.88435,-87.62926],"Mart Anthony's":[41.89012,-87.6575],"Bar La Rue":[41.88693,-87.64824]};
const A={"Carmine's":['1037 N Rush St',41.9017,-87.62788],"Petite Edith":['878 N Wells St',41.89848,-87.63435]};
const m=(a,b)=>Math.round(Math.hypot((a[1]-b[1])*.7443,a[0]-b[0])*111195);
(async()=>{const save=process.argv[2]=='save';const todo=[],skip=[];
for(const r of d){if(r.from=='OSM')continue;
if(r.from=='typed'&&(r.censusMoves==null||r.censusMoves>45)){skip.push(r.name);continue}
let at,street,source='census';
if(X[r.name]){at=X[r.name];source='census streets'}else if(A[r.name]){street=A[r.name][0];at=A[r.name].slice(1)}
else{at=r.census&&r.census.at;const n=r.street.match(/^(\d+)\s+([NSEW])\w*\.?\s+(\w+)/);if(!at||!n||!r.census.matched.replace(/^(\d+) [NSEW] /,'$1 ').startsWith(n[1]+' '+n[3].toUpperCase())||(/^\d+ [NSEW] /.test(r.census.matched)&&r.census.matched.split(' ')[1]!==n[2])){skip.push('CHECK '+r.name+' '+r.street+' > '+(r.census&&r.census.matched));continue}}
if(!(at[0]>41.8&&at[0]<42&&at[1]>-87.75&&at[1]<-87.6)){skip.push('BOX '+r.name);continue}
todo.push({r,at,street,source,moves:m(at,r.here)})}
const c={};todo.forEach(t=>{const k=t.r.from;c[k]=(c[k]||0)+1});
console.log('to save',todo.length,c,'largest',todo.slice().sort((a,b)=>b.moves-a.moves).slice(0,6).map(t=>t.r.name+' '+t.moves).join(', '));console.log('left alone:',skip.join('; '));
if(!save){console.log('DRY');process.exit()}
let n=0;for(const t of todo){const ref=db.collection('restaurants').doc(t.r.id);const now=await ref.get();const v=now.data();
if(!v||v.latitude!==t.r.here[0]||v.longitude!==t.r.here[1]||(v.address||{}).street!==t.r.street){console.log('changed since, skipped:',t.r.name);continue}
await ref.update({latitude:t.at[0],longitude:t.at[1],coordinates:{latitude:t.at[0],longitude:t.at[1],accuracy:'ADDRESS',source:t.source,lastUpdated:new Date().toISOString()},...(t.street?{'address.street':t.street}:{})});n++}
const s=await db.collection('restaurants').get();const by={};s.forEach(x=>{const k=x.data().coordinates;const key=k?k.source+'/'+(k.accuracy||''):'none';by[key]=(by[key]||0)+1});
console.log('saved',n,JSON.stringify(by),'SAVED');process.exit()})();
