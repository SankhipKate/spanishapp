const DATABASE='spanishapp-local-data';
const STORE='records';
let databasePromise;

function openDatabase(){
 if(!globalThis.indexedDB)return Promise.reject(new Error('IndexedDB is unavailable'));
 if(databasePromise)return databasePromise;
 databasePromise=new Promise((resolve,reject)=>{
  const request=indexedDB.open(DATABASE,1);
  request.onupgradeneeded=()=>{
   if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error('Could not open local database'));
  request.onblocked=()=>reject(new Error('Local database upgrade is blocked'));
 });
 return databasePromise;
}

export async function getLocalRecord(key){
 const db=await openDatabase();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readonly');
  const request=tx.objectStore(STORE).get(key);
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error('Could not read local record'));
 });
}

export async function setLocalRecord(key,value){
 const db=await openDatabase();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');
  tx.objectStore(STORE).put(value,key);
  tx.oncomplete=()=>resolve();
  tx.onerror=()=>reject(tx.error||new Error('Could not save local record'));
  tx.onabort=()=>reject(tx.error||new Error('Local save was aborted'));
 });
}
