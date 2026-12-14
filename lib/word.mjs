// Minimal WordprocessingML document, stored as UTF-8 ZIP entries. No macros,
// web pages, embedded fonts, external relationships or server conversion.
const enc=new TextEncoder();
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/';
const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
function crc32(bytes) {
  let crc=-1;
  for (const b of bytes) {
    crc^=b;
    for (let i=0;i<8;i++) crc=(crc>>>1) ^ ((crc&1)?0xedb88320:0);
  }
  return (crc^-1)>>>0;
}
function header(...values) {
  const bytes=new Uint8Array(values.reduce((sum,[n])=>sum+n,0));
  const view=new DataView(bytes.buffer);
  let i=0;
  for (const [n,v] of values) {
    if (n===2) view.setUint16(i,v,true); else view.setUint32(i,v,true);
    i+=n;
  }
  return bytes;
}
function zip(files) {
  const entries=[],directory=[];
  let offset=0,length=0;
  for(const [path,content] of Object.entries(files)) {
    const name=enc.encode(path),data=enc.encode(declaration+content);
    const fields=[[2,20],[2,0x800],[2,0],[2,0],[2,33],[4,crc32(data)],
      [4,data.length],[4,data.length],[2,name.length],[2,0]];
    const local=header([4,0x04034b50],...fields);
    const central=header([4,0x02014b50],[2,20],...fields,[2,0],[2,0],[2,0],[4,0],[4,offset]);
    entries.push(local,name,data);
    directory.push(central,name);
    offset+=local.length+name.length+data.length;
    length+=central.length+name.length;
  }
  const count=directory.length/2;
  const end=header([4,0x06054b50],[2,0],[2,0],[2,count],[2,count],[4,length],[4,offset],[2,0]);
  return new Blob([...entries,...directory,end],{type:mime});
}
function escapeXml(s) {
  return s.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
function para(text,size,color,after,keep=false,bold=false) {
  const heading=bold?'<w:b/>':'';
  return '<w:p><w:pPr>'+(keep?'<w:keepNext/>':'')+
    '<w:spacing w:after="'+after+'" w:line="330" w:lineRule="auto"/></w:pPr>'+
    '<w:r><w:rPr><w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="Microsoft YaHei"/>'+
    heading+'<w:color w:val="'+color+'"/><w:sz w:val="'+size+'"/></w:rPr>'+
    '<w:t xml:space="preserve">'+escapeXml(text)+'</w:t></w:r></w:p>';
}
export function makeWord({title,publisher,day,url,author,lines,translations}) {
  if (!lines?.length || lines.some(x=>!x.trim())) throw Error('未识别到可导出的英文。');
  if (translations && (translations.length!==lines.length || !lines.every((_,i)=>translations[i]?.trim())))
    throw Error('部分句子缺少译文，请重试或选择仅英文。');
  const body=[
    para([publisher,day].filter(Boolean).join('   /   ') || 'ReadAfar',20,'A62932',80,true,true),
    para(title,37,'171717',100,true,true)
  ];
  if (author) body.push(para(author,20,'5F5F5F',60,true));
  if (url) body.push(para(url,17,'5F5F5F',320,true));
  lines.forEach((line,i)=>{
    body.push(para(line,25,'262626',translations?45:165,!!translations));
    if (translations) body.push(para(translations[i],21,'5F5F5F',240));
  });
  const section='<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1280" w:right="1350" w:bottom="1280" w:left="1350" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr>';
  return zip({
    '[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="'+mime+'.main+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml':'<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+body.join('')+section+'</w:body></w:document>'
  });
}
export function wordName(item,bilingual) {
  const title=[...item.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim()].slice(0,86).join('');
  return [item.day||'ReadAfar',title,bilingual?'中英对照':'英文'].join(' - ')+'.docx';
}
