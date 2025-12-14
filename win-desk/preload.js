const { contextBridge, ipcRenderer } = require('electron');

// 暴露安全的API给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
  // 获取 API 基础地址
  getApiBase: () => ipcRenderer.invoke('get-api-base'),
  
  // 选择目录
  selectDirectory: () => ipcRenderer.invoke('select-directory'),
  
  // 选择文件
  selectFile: () => ipcRenderer.invoke('select-file'),
  
  // 平台信息
  platform: process.platform,
  
  // 是否是 Electron 环境
  isElectron: true
});
