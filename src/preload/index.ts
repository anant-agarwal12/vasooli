import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared/api'

// The window gets only these two functions. It cannot reach Node, files or the database directly.
const bridge: Bridge = {
  call: (method, input) => ipcRenderer.invoke('api', method, input),
  onChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('changed', handler)
    return () => ipcRenderer.removeListener('changed', handler)
  }
}

contextBridge.exposeInMainWorld('api', bridge)
