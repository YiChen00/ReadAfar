// All session data, including the optional Azure key, belongs to this tab.
const targets = ['zh-Hans','zh-CN','zh'];
export const services = { edge:'Edge 本机翻译', memory:'MyMemory', azure:'Azure Translator' };
const origins = {memory:'https://api.mymemory.translated.net', azure:'https://api.cognitive.microsofttranslator.com'};
export async function localStatus() {
  if (typeof globalThis.Translator?.availability !== 'function') return null;
  let pending = null;
  for (const targetLanguage of targets) {
    const pair = {sourceLanguage:'en',targetLanguage};
    try {
      const status = await Translator.availability(pair);
      if (status==='available') return {pair,status};
      if (['downloadable','downloading'].includes(status) && !pending) pending = {pair,status};
    } catch { /* Edge versions may accept different BCP-47 tags. */ }
  }
  return pending;
}
export function connectLocal(pair,progress) {
  return Translator.create({...pair,monitor(m) {
    m.addEventListener('downloadprogress',e=>progress(Math.round(e.loaded*100)));
  }});
}
export async function askOrigin(mode) {
  if (!origins[mode]) throw Error('未知翻译服务');
  const granted = await chrome.permissions.request({origins:[origins[mode]+'/*']});
  if (!granted) throw Error('未获得服务访问权限，未发送英文。');
}
const encoder = new TextEncoder();
export function splitBytes(s,limit=485) {
  const chunks = [];
  let current = '';
  for (const token of s.match(/\S+\s*|\s+/gu) || []) {
    if (encoder.encode(current + token).length > limit) {
      if (current.trim()) chunks.push(current.trim());
      current='';
    }
    if (encoder.encode(token).length>limit) {
      for (const char of token) {
        if (encoder.encode(current+char).length>limit) { chunks.push(current.trim());current=''; }
        current+=char;
      }
    } else current += token;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}
async function api(url, signal, opts={}) {
  try {
    const r = await fetch(url, {...opts, signal:AbortSignal.any([signal, AbortSignal.timeout(16000)]),
      redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
    if (r.status === 429) throw Error('已达到翻译服务限额，请稍后重试或换用其他服务。');
    if (r.status === 401 || r.status === 403) throw Error('服务拒绝访问，请检查权限、密钥和区域。');
    if (!r.ok) throw Error('翻译服务返回 HTTP '+r.status);
    return await r.json();
  } catch (e) {
    signal.throwIfAborted();
    if (e.name === 'TimeoutError') throw Error('翻译请求超时。');
    if (e instanceof TypeError || e instanceof SyntaxError) throw Error('翻译服务连接失败，请检查网络或切换服务。');
    throw e;
  }
}
function valid(s) {
  if (typeof s!=='string' || !s.trim() || s.length>20000) throw Error('未收到有效译文。');
  return s.trim();
}
function unescapeEntities(s) {
  const basic = {quot:'"',apos:"'",amp:'&',lt:'<',gt:'>',nbsp:' '};
  return s.replace(/&(quot|apos|amp|lt|gt|nbsp|#\d{1,6}|#x[a-f\d]{1,5});/ig,(_,k)=>
    k.startsWith('#') ? String.fromCodePoint(parseInt(k.slice(k[1]==='x'?2:1),k[1]==='x'?16:10)) : (basic[k.toLowerCase()] || ''));
}
async function remoteMemory(line,signal) {
  const out = [];
  for (const chunk of splitBytes(line)) {
    const q = new URLSearchParams({q:chunk,langpair:'en|zh-CN',mt:'1'});
    const r = await api(origins.memory+'/get?'+q,signal);
    if (r.quotaFinished || +r.responseStatus===429 || /MYMEMORY WARNING|DAILY FREE LIMIT/i.test(r.responseData?.translatedText || ''))
      throw Error('MyMemory 当日额度已用完，可稍后再试或改用其他翻译。');
    if (+r.responseStatus!==200) throw Error('MyMemory 未能翻译这句英文。');
    out.push(unescapeEntities(valid(r.responseData?.translatedText)));
  }
  return out.join('');
}
export async function translateBatch(lines, engine, signal) {
  signal.throwIfAborted();
  if (engine.mode==='azure') {
    const headers = {'Content-Type':'application/json; charset=utf-8','Ocp-Apim-Subscription-Key':engine.key};
    if (engine.region) headers['Ocp-Apim-Subscription-Region']=engine.region;
    const r = await api(origins.azure+'/translate?api-version=3.0&from=en&to=zh-Hans',signal,
      {method:'POST',headers,body:JSON.stringify(lines.map(Text=>({Text})))});
    if (!Array.isArray(r) || r.length!==lines.length) throw Error('返回句数与原文不符，已停止对齐。');
    return r.map(x=>valid(x.translations?.[0]?.text));
  }
  const result=[];
  for (const line of lines) {
    signal.throwIfAborted();
    if (engine.mode==='memory') result.push(await remoteMemory(line,signal));
    else if (engine.session) result.push(valid(await engine.session.translate(line,{signal})));
    else throw Error('本机模型尚未就绪，请先选择翻译方式。');
  }
  return result;
}
