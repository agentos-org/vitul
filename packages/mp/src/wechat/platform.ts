// A deliberately small slice of the callback API shared by WeChat and
// the development simulator. No Node or browser dependencies at runtime.
type Reply = {
  data?: unknown
  statusCode?: number
  tempFiles?: Array<{ name: string; path: string; size: number }>
}
type Failure = { errMsg?: string }
type Operation = (
  args: Record<string, unknown> & {
    success: (result: Reply) => void
    fail: (failure: Failure) => void
  }
) => void
export type Wechat = {
  env: { USER_DATA_PATH: string }
  getAppBaseInfo?: () => { language: string }
  getSystemInfoSync?: () => { language: string; platform?: string }
  getStorage: Operation
  setStorage: Operation
  removeStorage: Operation
  request: Operation
  chooseMessageFile: Operation
  navigateTo: Operation
  navigateBack: Operation
  redirectTo: Operation
  switchTab: Operation
  reLaunch: Operation
  shareFileMessage?: Operation
  saveFileToDisk?: Operation
  getDeviceInfo?: () => { platform: string }
  canIUse?: (name: string) => boolean
  getFileSystemManager: () => {
    mkdir: Operation
    rmdir?: Operation
    readFile: Operation
    writeFile: Operation
    unlink: Operation
  }
}
declare const wx: Wechat
export const platform = wx

export function invoke(
  fn: Operation,
  args: Record<string, unknown>
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    fn({
      ...args,
      success: resolve,
      fail: (err) => reject(new Error(err.errMsg || 'wechat_api_failed'))
    })
  })
}
