import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('movievibeDesktop', {
  notify: (title, body) => ipcRenderer.send('desktop-notify', { title, body }),
  selectDownloadDir: (currentPath) => ipcRenderer.invoke('select-download-dir', currentPath)
})
