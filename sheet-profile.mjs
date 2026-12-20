import {parseSheetUrl} from './engine.mjs?v=374';
import {fingerprint} from './stable.mjs?v=3';

export function usesLegacyMap(url){
  // Only the original spreadsheet has a historical migration manifest.
  try{return fingerprint(parseSheetUrl(url).id)==='3d7a64a3fa87daef4cc5fae76a8ade6d';}
  catch{return false;}
}
export function checkedSheet(url){
  const u=new URL(url);
  if(u.protocol!=='https:'||u.username||u.password||u.port)
    throw Error('Нужна HTTPS-ссылка на Google Таблицу.');
  return parseSheetUrl(url);
}
export async function writeProfile(api,uid,sheet,range,initial=false){
  if(!uid)return;
  checkedSheet(sheet);
  const resolution=initial?'ignore-duplicates':'merge-duplicates';
  await api('/rest/v1/user_settings?on_conflict=user_id',{
    method:'POST',headers:{Prefer:'resolution='+resolution+',return=minimal'},
    body:JSON.stringify({user_id:uid,sheet_url:sheet,sheet_range:range,updated_at:new Date().toISOString()})
  });
}
export async function restoreProfile(api,state,connect,verify){
  const uid=state.user?.id;
  if(!uid)return;
  const rows=await api('/rest/v1/user_settings?user_id=eq.'+encodeURIComponent(uid)+'&select=sheet_url,sheet_range');
  if(state.user?.id!==uid)return;
  if(!Array.isArray(rows)||rows.length>1)throw Error('Ошибка чтения настроек словаря.');
  const cached=state.source==='sheet'&&state.words.length>0&&!!state.sheet;
  if(!rows.length){
    // Old installs stored the default even before a successful download.
    if(cached){
      const {sheet,range}=state;
      await verify(sheet,range);
      if(state.user?.id===uid&&sheet===state.sheet&&range===state.range)
        await writeProfile(api,uid,sheet,range,true);
    }
    return;
  }
  const {sheet_url:sheet,sheet_range:range}=rows[0];
  checkedSheet(sheet);
  if(!cached||sheet!==state.sheet||range!==state.range)await connect(sheet,range);
}
