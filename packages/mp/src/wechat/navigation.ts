import { invoke, platform as wx } from './platform'

type Target = string | { url: string }
const url = (target: Target) =>
  typeof target === 'string' ? target : target.url

export async function navigateTo(target: Target) {
  await invoke(wx.navigateTo.bind(wx), { url: url(target) })
}
export async function redirectTo(target: Target) {
  await invoke(wx.redirectTo.bind(wx), { url: url(target) })
}
export async function reLaunch(target: Target) {
  await invoke(wx.reLaunch.bind(wx), { url: url(target) })
}
export async function switchTab(target: Target) {
  await invoke(wx.switchTab.bind(wx), { url: url(target) })
}
export async function navigateBack(options: number | { delta?: number } = 1) {
  const delta = typeof options === 'number' ? options : (options.delta ?? 1)
  if (!Number.isSafeInteger(delta) || delta < 1) throw Error('invalid_delta')
  await invoke(wx.navigateBack.bind(wx), { delta })
}
