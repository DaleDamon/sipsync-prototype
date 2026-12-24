// Read only: lists street crossings near a few restaurants.
const axios=require('axios');
(async()=>{const {data}=await axios.get('https://sipsync-backend-vo57.onrender.com/api/restaurants');
const L=data.restaurants;const f=(n)=>L.find(r=>r.name===n);
for(const n of ["Hugo's Frog Bar & Fish House","Boka","Perilla Steakhouse","Terrace 16","Ciccio Mio","Chicago Cut Steakhouse","The Alston","Andros Taverna","Pompette"]){const r=f(n);
const a=`${r.address.street.replace(/\s*#.*$/,'').replace(/\./g,'')}, Chicago, IL ${r.address.zipCode||''}`;
let c;try{const q=await axios.get('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress',{params:{address:a,benchmark:'Public_AR_Current',format:'json'},timeout:20000});const h=q.data.result.addressMatches[0];c=h&&`${h.coordinates.y.toFixed(5)},${h.coordinates.x.toFixed(5)} ${h.matchedAddress.split(',')[0]} [${h.addressComponents.fromAddress}-${h.addressComponents.toAddress} ${h.tigerLine.side}]`}catch(e){c=e.message}
console.log(`${n} | ${a} | now ${r.latitude},${r.longitude} | ${c}`)}
for(const [n,own] of [["The Alston",null],["Andros Taverna",/Milwaukee/],["Pompette",/Damen/]]){const r=f(n);const y=r.latitude,x=r.longitude,d=.0035;
const {data:t}=await axios.get('https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/identify',{timeout:40000,params:{geometry:JSON.stringify({xmin:x-d,ymin:y-d,xmax:x+d,ymax:y+d}),geometryType:'esriGeometryEnvelope',sr:4326,layers:'all',tolerance:0,mapExtent:[x-d,y-d,x+d,y+d].join(),imageDisplay:'800,800,96',returnGeometry:true,f:'json'}});
const roads={};for(const s of t.results||[]){const k=s.attributes.NAME||s.attributes.BASENAME||s.value;if(s.geometry&&s.geometry.paths)(roads[k]=roads[k]||[]).push(...s.geometry.paths)}
const names=Object.keys(roads);const word=own||new RegExp(r.address.street.match(/^\d+\s+(?:[NSEW]\w*\.?\s+)?(\w+)/)[1]);
const mine=names.filter(k=>word.test(k));console.log(`== ${n} own:${mine} of ${names.length}`);const seen=new Set();
for(const m of mine)for(const k of names){if(mine.includes(k))continue;for(const p of roads[m])for(let i=1;i<p.length;i++)for(const q of roads[k])for(let j=1;j<q.length;j++){
const [a,b,c,e]=[p[i-1],p[i],q[j-1],q[j]];const D=(b[0]-a[0])*(e[1]-c[1])-(b[1]-a[1])*(e[0]-c[0]);if(!D)continue;
const u=((c[0]-a[0])*(e[1]-c[1])-(c[1]-a[1])*(e[0]-c[0]))/D,v=((c[0]-a[0])*(b[1]-a[1])-(c[1]-a[1])*(b[0]-a[0]))/D;
if(u<-.02||u>1.02||v<-.02||v>1.02)continue;const o=`${k} ${(a[1]+u*(b[1]-a[1])).toFixed(5)},${(a[0]+u*(b[0]-a[0])).toFixed(5)}`;if(!seen.has(o)){seen.add(o);console.log(o)}}}}
console.log('END');process.exit()})().catch(e=>{console.log('ERR',e.message,'END');process.exit()});
