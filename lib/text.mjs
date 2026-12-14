// Dates are publisher calendar labels, not UTC instants. Never parse a local date as UTC.
export const MONTHS = 'January February March April May June July August September October November December'.split(' ');
export const two = n => String(n).padStart(2, '0');
export function ymd(d = new Date()) {
  return [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('-');
}
export function localDay(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}
export function offsetDay(key, n) {
  const d = localDay(key);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export const clean = s => (s || '').replace(/[\u200B\u00AD\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
export const words = /[a-zA-ZÀ-ÖØ-öø-ÿ]+(?:['’\-‑][a-zA-ZÀ-ÖØ-öø-ÿ]+)*/g;
export const countWords = s => s.match(words)?.length || 0;

const sentenceBreaker = new Intl.Segmenter('en', { granularity: 'sentence' });
function staysTogether(prev, next) {
  if (/\b(Mr|Mrs|Ms|Dr|Prof|St|Mt|Gen|Rev|Sr|Jr|Capt|Sen|Gov|Rep|No|Fig|Co|vs|e\.g|i\.e|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.$/i.test(prev)) return true;
  if (/\b[A-Z]\.$/.test(prev) && !/\b(?:[A-Z]\.){2,}$/.test(prev)) return true;
  if (/\b(?:[A-Z]\.){2,}$/.test(prev)) return !/^(?:We|It|There|The|That|This|These|Those|But|He|She|They|In|On|An?|For|And|However|Yet)\b/.test(next);
  return false;
}
export function sentences(paragraphs) {
  const result = [];
  for (const p of paragraphs) {
    const lines = [];
    for (const {segment} of sentenceBreaker.segment(clean(p))) {
      const s = segment.trim();
      if (!s) continue;
      if (lines.length && staysTogether(lines.at(-1), s)) lines[lines.length - 1] += ' ' + s;
      else lines.push(s);
    }
    result.push(...lines.filter(s => countWords(s) > 0));
  }
  return result;
}
export const formMap = new Map(Object.entries({
  mice:'mouse', feet:'foot', teeth:'tooth', people:'person', men:'man', women:'woman', children:'child',
  leaves:'leaf', lives:'life', wolves:'wolf', knives:'knife', halves:'half', geese:'goose', data:'datum',
  was:'be', were:'be', is:'be', are:'be', am:'be', been:'be', being:'be', had:'have', has:'have',
  done:'do', did:'do', went:'go', gone:'go', saw:'see', seen:'see', made:'make', took:'take',
  taken:'take', gave:'give', given:'give', said:'say', ran:'run', dealt:'deal', grew:'grow', grown:'grow',
  found:'find', thought:'think', knew:'know', known:'know', wrote:'write', written:'write', left:'leave',
  became:'become', began:'begin', begun:'begin', held:'hold', brought:'bring', built:'build', came:'come',
  stood:'stand', spent:'spend', felt:'feel', caught:'catch', taught:'teach', led:'lead', paid:'pay',
  heard:'hear', kept:'keep', met:'meet', lost:'lose', spoke:'speak', spoken:'speak', chosen:'choose',
  chose:'choose', sent:'send', told:'tell', won:'win', sold:'sell', bought:'buy', broke:'break',
  broken:'break', rose:'rise', risen:'rise', drove:'drive', driven:'drive', fell:'fall', fallen:'fall'
}));
const common = new Map(Object.entries({
  "i'm":"I am 的缩写，我是／我正…", "you're":"you are 的缩写，你是／你们是", "they're":"they are 的缩写，他们是",
  "we're":"we are 的缩写，我们是／我们正…", "it's":"it is 或 it has 的缩写", "she's":"she is 或 she has 的缩写",
  "he's":"he is 或 he has 的缩写", "that's":"that is 或 that has 的缩写", "there's":"there is 或 there has 的缩写",
  "can't":"cannot 的缩写，不能", "cannot":"不能，无法", "won't":"will not 的缩写，不会／不愿",
  "don't":"do not 的缩写，不／不要", "doesn't":"does not 的缩写，不", "didn't":"did not 的缩写，没有",
  "aren't":"are not 的缩写", "isn't":"is not 的缩写", "wasn't":"was not 的缩写", "weren't":"were not 的缩写",
  "haven't":"have not 的缩写，尚未", "hasn't":"has not 的缩写，尚未", "hadn't":"had not 的缩写，当时还没有",
  "couldn't":"could not 的缩写，不能", "wouldn't":"would not 的缩写，不愿／不会", "shouldn't":"should not 的缩写，不应该",
  "let's":"let us 的缩写，让我们…", "we've":"we have 的缩写", "i've":"I have 的缩写", "they've":"they have 的缩写",
  "i'll":"I will 或 I shall 的缩写", "you'll":"you will 的缩写", "we'll":"we will 或 we shall 的缩写",
  "i'd":"I would 或 I had 的缩写", "what's":"what is 或 what has 的缩写", "ai":"人工智能（artificial intelligence）",
  "measure":"n. 衡量标准，措施，计量单位 v. 测量，衡量", "planner":"n. 规划者，策划人，记事簿",
  "route":"n. 路线，路径 v. 按某路线发送", "shade":"n. 阴凉处，树荫，色调 v. 遮蔽"
}));
export function lookup(dict, token) {
  const name = token.toLowerCase().replaceAll('’', "'").replaceAll('‑','-');
  const key = name.replace(/'s$/, '');
  const candidates = [name, key, formMap.get(key)];
  if (/ies$|ied$/.test(key)) candidates.push(key.slice(0,-3) + 'y');
  if (/es$/.test(key)) candidates.push(key.slice(0,-1), key.slice(0,-2));
  if (/s$/.test(key)) candidates.push(key.slice(0,-1));
  if (/(ing|ed|er|est)$/.test(key)) {
    const stem = key.replace(/(ing|ed|er|est)$/, '');
    if (/(.)\1$/.test(stem)) candidates.push(stem.slice(0,-1));
    if (stem.endsWith('i')) candidates.push(stem.slice(0,-1) + 'y');
    candidates.push(stem+'e', stem);
  }
  for (const word of candidates) {
    if (word && common.has(word)) return {word,definition:common.get(word)};
    if (word && dict.has(word)) return { word, definition: dict.get(word) };
  }
  if (name.includes('-')) {
    const parts=name.split('-').map(t=>lookup(dict,t));
    if (parts.length<=4 && parts.every(Boolean)) {
      return {word:name,definition:'分词释义（需结合上下文）\n'+parts.map(t=>t.word+' · '+t.definition.split('；')[0]).join('\n')};
    }
  }
  return null;
}
