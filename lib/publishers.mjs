import { MONTHS, offsetDay, ymd } from './text.mjs';

// Article hosts and index-only hosts are separate. A link inside a feed never
// gets to choose which domain we can fetch an article from.
const east='America/New_York', london='Europe/London';
const feed=(url,topic)=>({type:'feed',url,topic});
const cards=(url,topic)=>({type:'cards',url,topic});
function publication(name,label,hosts,rank,zone,indexes=[],archive='') {
  return {name,label,hosts:hosts.split(' '),rank,zone,indexes,archive};
}
export const sources={
  guardian:publication('The Guardian','卫报','www.theguardian.com',5,london,[],'guardian'),
  live:publication('Live Science','生活科学','www.livescience.com',5,east,[],'month'),
  indy:publication('The Independent','独立报','www.independent.co.uk www.the-independent.com',4,london,[],'indy'),
  conversation:publication('The Conversation','对话','theconversation.com',5,east,[
    feed('https://theconversation.com/us/home-page/articles.atom','社会'),
    feed('https://theconversation.com/us/education/articles.atom','教育'),
    feed('https://theconversation.com/us/technology/articles.atom','科技')
  ]),
  psychology:publication('Psychology Today','今日心理学','www.psychologytoday.com',5,east,[
    feed('https://www.psychologytoday.com/us/front/feed','心理')
  ]),
  daily:publication('ScienceDaily','每日科学','www.sciencedaily.com',5,east,[
    feed('https://www.sciencedaily.com/rss/all.xml','科学')
  ]),
  bbc:publication('BBC','英国广播公司','www.bbc.com www.bbc.co.uk',4,london,[
    feed('https://feeds.bbci.co.uk/news/technology/rss.xml','科技'),
    feed('https://feeds.bbci.co.uk/news/science_and_environment/rss.xml','科学'),
    feed('https://feeds.bbci.co.uk/news/business/rss.xml','商业')
  ]),
  sciam:publication('Scientific American','科学美国人','www.scientificamerican.com',4,east,[
    feed('https://www.scientificamerican.com/platform/syndication/rss/','科学')
  ]),
  npr:publication('NPR','美国国家公共广播电台','www.npr.org',4,east,[
    feed('https://feeds.npr.org/1007/rss.xml','科学'),
    feed('https://feeds.npr.org/1128/rss.xml','健康'),
    feed('https://feeds.npr.org/1013/rss.xml','教育')
  ]),
  economist:publication('The Economist','经济学人','www.economist.com',4,london,[
    feed('https://www.economist.com/finance-and-economics/rss.xml','商业'),
    feed('https://www.economist.com/science-and-technology/rss.xml','科技')
  ]),
  atlantic:publication('The Atlantic','大西洋月刊','www.theatlantic.com',4,east,[
    feed('https://www.theatlantic.com/feed/all/','文化')
  ]),
  quartz:publication('Quartz','石英财经网','qz.com',4,east,[
    feed('https://qz.com/rss','商业')
  ]),
  hbr:publication('Harvard Business Review','哈佛商业评论','hbr.org',4,east,[
    {...feed('https://feeds.feedburner.com/harvardbusiness','职场'),fallback:cards('https://hbr.org/the-latest','职场')}
  ]),
  bps:publication('BPS Research Digest','英国心理学会研究文摘','www.bps.org.uk',4,london,[
    cards('https://www.bps.org.uk/research-digest','心理')
  ]),
  popsci:publication('Popular Science','大众科学','www.popsci.com',4,east,[
    feed('https://www.popsci.com/feed/','科学')
  ],'wordpress'),
  discover:publication('Discover Magazine','探索杂志','www.discovermagazine.com',4,east,[
    {...feed('https://feeds.feedburner.com/AllDiscovermagazinecomContent','科学'),
     fallback:feed('https://www.discovermagazine.com/rss/all','科学')}
  ]),
  nyt:publication('The New York Times','纽约时报','www.nytimes.com',3,east,[
    feed('https://rss.nytimes.com/services/xml/rss/nyt/Science.xml','科学'),
    feed('https://rss.nytimes.com/services/xml/rss/nyt/Education.xml','教育'),
    feed('https://rss.nytimes.com/services/xml/rss/nyt/Health.xml','健康')
  ],'nytimes'),
  science:publication('Science','科学','www.science.org',3,east,[
    feed('https://www.science.org/rss/news_current.xml','科学')
  ]),
  week:publication('The Week','一周杂志','theweek.com',3,london,[],'month'),
  forbes:publication('Forbes','福布斯','www.forbes.com',3,east,[
    feed('https://www.forbes.com/business/feed/','商业')
  ]),
  digest:publication("Reader's Digest",'读者文摘','www.rd.com',3,east,[
    feed('https://www.rd.com/feed/','生活')
  ],'wordpress')
};
const channels={science:'科学',education:'教育',environment:'环境',technology:'科技',society:'社会'};
export const recentDays=30;
export function archives(day, today=ymd()) {
  const [y,m,d]=day.split('-');
  const stamp='/'+[y,MONTHS[+m-1].slice(0,3).toLowerCase(),d].join('/')+'/';
  const recent=day>=offsetDay(today,1-recentDays) && day<=today;
  const groups=[];
  for(const [source,pub] of Object.entries(sources)) {
    const origin='https://'+pub.hosts[0];
    let list=[];
    switch(pub.archive) {
      case 'month':
        list=[{type:'month',url:origin+'/archive/'+y+'/'+m,topic:source==='week'?'社会':'科学'}];
        break;
      case 'indy':
        list=[{type:'indy',url:origin+'/archive/'+day}];
        break;
      case 'guardian':
        list=Object.entries(channels).map(([section,topic])=>({
          type:'guardian',topic,stamp,url:origin+'/'+section+stamp+'all'
        }));
        break;
      case 'nytimes':
        // Today's RSS channels are narrower than the complete daily directory.
        list=recent ? pub.indexes : [{type:'nytimes',url:origin+'/sitemap/'+day.replaceAll('-','/')+'/'}];
        break;
      case 'wordpress': {
        // Request listing metadata and explicit word counts only, never post content.
        const url=new URL('/wp-json/wp/v2/posts',origin);
        url.search=new URLSearchParams({after:offsetDay(day,-1)+'T23:59:59',before:offsetDay(day,1)+'T00:00:00',
          per_page:'100',_fields:'date,title,link,word_count,wordCount'});
        list=[{type:'wordpress',url:url.href,topic:pub.indexes[0].topic,fallback:recent?pub.indexes[0]:null}];
        break;
      }
      default: if (recent) list=pub.indexes;
    }
    groups.push(list.map(job=>({...job,source,day})));
  }
  // A publisher's second channel waits until every other publisher has had a turn.
  const jobs=[];
  while (groups.some(g=>g.length)) for (const g of groups) if (g.length) jobs.push(g.shift());
  return jobs;
}
const formatters=new Map();
export function publicationDay(text,zone) {
  if (!text) return '';
  if (/^\d{4}-\d\d-\d\d(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?$/.test(text)) return text.slice(0,10);
  const ms=Date.parse(text);
  if (!Number.isFinite(ms)) return '';
  if (!formatters.has(zone)) formatters.set(zone,new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));
  return formatters.get(zone).format(ms);
}
export function indexHosts(pub) {
  const names=new Set(pub.hosts);
  for (const index of pub.indexes) {
    names.add(new URL(index.url).hostname);
    if (index.fallback) names.add(new URL(index.fallback.url).hostname);
  }
  return names;
}
