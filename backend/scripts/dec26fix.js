const R='/opt/render/project/src/backend/'; const {db,admin}=require(R+'firebase');
const {HISTORY_COLLECTION,buildEntry}=require(R+'utils/wineHistory'); const {markChanged}=require(R+'utils/wineCache');
const FIX=[['XoQEIJFPMqHju1pczZRy','05zFDToPsTjmCAVaKfB2',{year:'20222'},{year:'2022'}],['ihF4EwmMfxbLlNTStATs','2llDySxVIGyH8o5lgs6h',{year:'20',varietal:'Cuvée'},{year:'',varietal:'Cuvée 20'}]];
(async()=>{const batchId=db.collection(HISTORY_COLLECTION).doc().id;
for(const [rid,wid,was,now] of FIX){const ref=db.doc(`restaurants/${rid}/wines/${wid}`);const before=(await ref.get()).data();
 for(const k in was) if(before[k]!==was[k]) throw new Error(wid+' changed: '+before[k]);
 const e=buildEntry({action:'changed',restaurantId:rid,wineId:wid,before,after:{...before,...now},context:{source:'script',batchId,by:'claude (vintage typo)',at:admin.firestore.FieldValue.serverTimestamp()}});
 console.log(before.producer,JSON.stringify(was),'->',JSON.stringify(now),e?'history ok':'NO HISTORY');
 if(process.argv[2]==='save'){const b=db.batch();b.update(ref,{...now,updatedAt:new Date()});if(e)b.set(db.collection(HISTORY_COLLECTION).doc(),e);await b.commit();await markChanged(db,rid);console.log('saved');}}
process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});
