const R='/opt/render/project/src/backend/'; const {db}=require(R+'firebase'); const {execSync}=require('child_process');
console.log=((l)=>(...a)=>l(...a))(console.log);
(async()=>{
  const s=await db.collectionGroup('wines').select('year','producer','varietal','region','price','glassPrice').get();
  s.forEach(d=>{const y=d.data().year; const t=String(y??'').trim(); if(t&&!/^(19|20)\d\d$/.test(t)&&!/^n\.?v\.?$/i.test(t)&&!/^mv$/i.test(t)) console.log(d.ref.path.replace('restaurants/',''),JSON.stringify(d.data()));
    else if(/^\d{4}$/.test(t)&&+t>2026) console.log('FUTURE',d.ref.path,JSON.stringify(d.data()));});
  const m=await db.doc('system/catalogMarks').get(); console.log('marks',JSON.stringify(m.data()||null),'instance',process.env.RENDER_GIT_COMMIT);
  const sh=c=>execSync(c,{shell:'/bin/bash'}).toString().trim();
  const A='https://sipsync-backend-vo57.onrender.com/api';
  for(let i=0;i<3;i++) console.log('restaurants s',sh(`curl -s -o /dev/null -w '%{time_total} %{size_download}' ${A}/restaurants`));
  console.log(sh(`curl -s '${A}/wines/search?keyword=&grape=Cabernet+Sauvignon&limit=9999' | python3 -c "import sys,json;d=json.load(sys.stdin);print('search',sum(len(r['wines']) for r in d['results']),d['totalWines'])"`));
  console.log(sh(`curl -sI ${A}/health | grep -iE 'x-|strict|content-sec|referrer'`));
  console.log(sh(`curl -sI https://sipsync.tech/ | grep -iE 'HTTP|x-|strict|content-sec|referrer|permissions'`));
  console.log(sh(`curl -s https://sipsync.tech/robots.txt; curl -s https://sipsync.tech/sitemap.xml | grep -c '<url>'; curl -s https://sipsync.tech/restaurant/cQJKtSc4CAWNIFEE4zOd.html | grep -oE '<title>.*</title>|<link rel="canonical[^>]*>'`));
  process.exit(0);
})();
