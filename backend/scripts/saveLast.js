// node sl.js        shows what would change
// node sl.js save   saves it
const {db}=require('/opt/render/project/src/backend/firebase');
// name: [saved now, new, source]
const T={"Hugo's Frog Bar & Fish House":[[41.9005,-87.6258],[41.90096,-87.62769],'census'],"Boka":[[41.9139,-87.6482],[41.91295,-87.64826],'census'],
"Perilla Steakhouse":[[41.8855,-87.6266],[41.88637,-87.62624],'census'],"Terrace 16":[[41.8884,-87.6265],[41.88892,-87.62689],'census'],
"Ciccio Mio":[[41.8894029,-87.6351939],[41.88922,-87.63451],'census'],"Chicago Cut Steakhouse":[[41.8876,-87.6324],[41.88801,-87.63262],'census'],
"The Alston":[[41.8962,-87.6286],[41.896,-87.6283],'census streets'],"Andros Taverna":[[41.9272976,-87.704872],[41.92729,-87.70469],'census streets'],
"Pompette":[[41.917,-87.6772],[41.9172,-87.6777],'census streets']};
const count=(s)=>{const by={};s.forEach(x=>{const k=x.data().coordinates;const key=k?k.source+'/'+(k.accuracy||''):'none';by[key]=(by[key]||0)+1});return JSON.stringify(by)};
(async()=>{const save=process.argv[2]==='save';const col=db.collection('restaurants');const s=await col.get();const now=new Date().toISOString();
const moves=[],labels=[];s.forEach(d=>{const v=d.data(),t=T[v.name],c=v.coordinates||{};
if(t){if(v.latitude!==t[0][0]||v.longitude!==t[0][1])return console.log('changed since, skipped:',v.name);
moves.push([v.name,Math.round(Math.hypot((t[1][1]-t[0][1])*.7443,t[1][0]-t[0][0])*364810),d.ref,{latitude:t[1][0],longitude:t[1][1],coordinates:{latitude:t[1][0],longitude:t[1][1],accuracy:'ADDRESS',source:t[2],lastUpdated:now}}])}
else if(c.source==='google'&&c.accuracy==='APPROXIMATE')labels.push([d.ref,{'coordinates.source':'openstreetmap'}])});
console.log('before',count(s));console.log('move',moves.length,moves.map(m=>m[0]+' '+m[1]+'ft').join(', '),'| relabel',labels.length);
if(!save){console.log('DRY DONE');process.exit()}
const b=db.batch();moves.forEach(m=>b.update(m[2],m[3]));labels.forEach(l=>b.update(l[0],l[1]));await b.commit();
console.log('after',count(await col.get()),'SAVE DONE');process.exit()})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
