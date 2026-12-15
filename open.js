import {readRecord} from './lib/update-state.mjs';

// A dedicated dashboard keeps the user's Edge home and New Tab settings intact.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});

// On reload Edge closes extension pages. Reopen only after a user-confirmed update.
chrome.runtime.onInstalled.addListener(({reason})=>{
  if (reason!=='update') return;
  void (async()=>{
    const pending=await readRecord('pending');
    if (!pending || pending.id!==chrome.runtime.id || pending.to!==chrome.runtime.getManifest().version) return;
    const url=chrome.runtime.getURL('index.html');
    const tabs=await chrome.runtime.getContexts({contextTypes:['TAB'],documentUrls:[url]});
    if (!tabs.length) await chrome.tabs.create({url});
  })().catch(()=>{}); // A manual open will also complete the data check.
});
