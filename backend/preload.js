const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel, callback) => {
  const subscription = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, subscription);
  return () => ipcRenderer.removeListener(channel, subscription);
};

const windowControls = {
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  onMaximizedChange: (callback) => listen('window:maximized', callback),
};

contextBridge.exposeInMainWorld('snatchy', {
  getState: () => ipcRenderer.invoke('app:get-state'),
  setTheme: (theme) => ipcRenderer.invoke('app:set-theme', theme),
  selectFolder: () => ipcRenderer.invoke('dialog:select-folder'),
  startDownload: (options) => ipcRenderer.invoke('download:start', options),
  scanDownload: (options) => ipcRenderer.invoke('download:scan', options),
  cancelDownload: (id) => ipcRenderer.invoke('download:cancel', id),
  openFolder: (folderPath) => ipcRenderer.invoke('folder:open', folderPath),
  openFile: (filePath) => ipcRenderer.invoke('file:open', filePath),
  resolvePodcast: (url) => ipcRenderer.invoke('podcast:resolve', url),
  onStarted: (callback) => listen('download:started', callback),
  onInfo: (callback) => listen('download:info', callback),
  onRecording: (callback) => listen('download:recording', callback),
  onProgress: (callback) => listen('download:progress', callback),
  onLog: (callback) => listen('download:log', callback),
  onFinishing: (callback) => listen('download:finishing', callback),
  onCompleted: (callback) => listen('download:completed', callback),
  onFailed: (callback) => listen('download:failed', callback),
});

contextBridge.exposeInMainWorld('electron', windowControls);
