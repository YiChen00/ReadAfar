// Separate from reading data. No database is created during ordinary reading.
const database='ReadAfar.install',store='records';
async function transaction(mode,work) {
  if (mode==='readonly' && !(await indexedDB.databases()).some(item=>item.name===database)) return;
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(database,1);
    req.onupgradeneeded=()=>req.result.createObjectStore(store);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(store,mode,{durability:'strict'});
      tx.onabort=()=>reject(tx.error || Error('本机备份未完成。'));
      let req;
      try { req=work(tx.objectStore(store)); }
      catch(e) { tx.abort(); reject(e); return; }
      tx.oncomplete=()=>resolve(req?.result);
    });
  } finally { db.close(); }
}
export const readRecord=key=>transaction('readonly',s=>s.get(key));
export const storeRecord=(key,value)=>transaction('readwrite',s=>value===undefined?s.delete(key):s.put(value,key));
export const finishInstall=record=>transaction('readwrite',s=>{
  s.put({snapshot:record.snapshot,from:record.from,to:record.to,at:record.at},'previous');
  s.delete('pending');
});
