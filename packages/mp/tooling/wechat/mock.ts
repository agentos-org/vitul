import type { Wechat } from '../../src/wechat/platform'
const storage = new Map<string, unknown>()
const files = new Map<string, string>()
let sequence = 0

type Action =
  | 'navigateTo'
  | 'navigateBack'
  | 'redirectTo'
  | 'switchTab'
  | 'reLaunch'
let move: (action: Action, url: string, delta: number) => Promise<void>
export function installRouter(handler: typeof move) {
  move = handler
}
function navigation(action: Action): Wechat['navigateTo'] {
  return ({ url = '', delta = 1, success, fail }) => {
    move(action, String(url), Number(delta)).then(
      () => success?.({}),
      (e) => fail?.({ errMsg: e.message })
    )
  }
}

function download(path: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([files.get(path)!], { type: 'text/plain;charset=utf-8' })
  )
  link.download = path.split('/').pop()!
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const mock: Wechat = {
  env: { USER_DATA_PATH: 'preview' },
  getAppBaseInfo: () => ({ language: document.documentElement.lang }),
  getDeviceInfo: () => ({ platform: 'browser' }),
  navigateTo: navigation('navigateTo'),
  navigateBack: navigation('navigateBack'),
  redirectTo: navigation('redirectTo'),
  reLaunch: navigation('reLaunch'),
  switchTab: navigation('switchTab'),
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
  chooseMessageFile({ count, extension, success, fail }) {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = Number(count) > 1
    input.accept = (extension as string[]).map((ext) => '.' + ext).join(',')
    input.oncancel = () => fail({ errMsg: 'chooseMessageFile:fail cancel' })
    input.onchange = async () => {
      const picked = Array.from(input.files ?? [])
      if (
        picked.length > Number(count)
        || picked.some((f) => f.size > 512 * 1024)
      )
        return fail({ errMsg: 'invalid_file' })
      try {
        const tempFiles = await Promise.all(
          picked.map(async (f) => {
            const path = 'selected/' + ++sequence
            files.set(path, await f.text())
            return { path, name: f.name, size: f.size }
          })
        )
        success({ tempFiles })
      } catch {
        fail({ errMsg: 'read_failed' })
      }
    }
    input.click()
  },
  saveFileToDisk({ filePath, success }) {
    download(String(filePath))
    success({})
  },
  shareFileMessage({ filePath, fileName, success, fail }) {
    const zh = document.documentElement.lang.startsWith('zh')
    const label = zh
      ? '模拟转发 · 仅下载副本，不发送到微信'
      : 'Simulate sharing · Download a copy only'
    if (!confirm(label + '\n' + fileName))
      return fail({ errMsg: 'shareFileMessage:fail cancel' })
    download(String(filePath))
    success({})
  },
  getFileSystemManager: () => ({
    mkdir({ success }) {
      success({})
    },
    rmdir({ success }) {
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
