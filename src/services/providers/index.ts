import { IndexedDBProvider } from './indexedDbProvider'
import { RemoteApiProvider } from './remoteApiProvider'
import type { StorageDriverName, StorageProvider } from './types'

const configuredDriver = (import.meta.env.VITE_STORAGE_DRIVER || 'local') as StorageDriverName
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api'

let instance: StorageProvider | null = null

export function getStorageProvider(): StorageProvider {
  if (!instance) {
    if (configuredDriver === 'api') {
      instance = new RemoteApiProvider(apiBaseUrl)
    } else {
      instance = new IndexedDBProvider()
    }
  }
  return instance
}

export type { StorageProvider, StorageDriverName }
