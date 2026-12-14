// A dedicated dashboard keeps the user's Edge home and New Tab settings intact.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});
