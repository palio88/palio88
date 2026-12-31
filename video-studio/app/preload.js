const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = name => async arg => {
  const r = await ipcRenderer.invoke(name, arg);
  if (r.error) throw new Error(r.error);
  return r.ok;
};
contextBridge.exposeInMainWorld('studio', {
  ...Object.fromEntries(['home', 'drops', 'dropNotes', 'openDrop', 'bring', 'saveNotes', 'open', 'pickFootage', 'pickLibrary', 'pickFiles', 'addFiles', 'create', 'save', 'render', 'suggest', 'clean', 'cutout', 'publish', 'copy', 'still', 'saveThumb', 'stop', 'reveal'].map(n => [n, call(n)])),
  pathOf: file => webUtils.getPathForFile(file),
  onProgress: fn => { ipcRenderer.on('progress', (_e, p) => fn(p)); },
});
