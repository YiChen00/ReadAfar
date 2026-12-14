export const $ = id => document.getElementById(id);
export function el(type, cls, text) {
  const n=document.createElement(type);
  if (cls) n.className=cls;
  if (text!==undefined) n.textContent=text;
  return n;
}
export function icon(name) {
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.classList.add('ico');
  svg.setAttribute('aria-hidden','true');
  const use=document.createElementNS(ns,'use');
  use.setAttribute('href','#i-'+name);
  svg.append(use);
  return svg;
}
