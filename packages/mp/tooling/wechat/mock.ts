import type { Wechat } from '../../src/wechat/platform'
const storage = new Map<string, unknown>()
const files = new Map<string, string>()
const mock: Wechat = {
  env: { USER_DATA_PATH: 'preview' },
  getAppBaseInfo: () => ({ language: document.documentElement.lang }),
  getStorage({ key, success, fail }) {
    if (storage.has(String(key)))
      success({ data: structuredClone(storage.get(String(key))) })
    else fail({ errMsg: 'data not found' })
  },
  setStorage({ key, data, success }) {
    storage.set(String(key), structuredClone(data))
    success({})
  },
  removeStorage({ key, success }) {
    storage.delete(String(key))
    success({})
  },
  request({ url, success }) {
    success({ statusCode: 200, data: JSON.stringify({ mock: true, url }) })
  },
  chooseMessageFile({ success }) {
    const path = 'selected/hello.txt'
    files.set(path, 'Vitul Notes')
    success({ tempFiles: [{ name: 'hello.txt', path, size: 11 }] })
  },
  getFileSystemManager: () => ({
    mkdir({ success }) {
      success({})
    },
    writeFile({ filePath, data, success }) {
      files.set(String(filePath), String(data))
      success({})
    },
    readFile({ filePath, success, fail }) {
      if (files.has(String(filePath)))
        success({ data: files.get(String(filePath)) })
      else fail({ errMsg: 'file not found' })
    },
    unlink({ filePath, success }) {
      files.delete(String(filePath))
      success({})
    }
  })
}
Object.assign(globalThis, { wx: mock })
