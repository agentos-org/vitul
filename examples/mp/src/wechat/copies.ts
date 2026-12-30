import { storage, fs } from '@litevar/vitul-mp'

export type Copy = { id: string; name: string }
export async function listCopies() {
  return (await storage.get<Copy[]>('copies')) ?? []
}

export async function saveCopy(name: string, text: string) {
  const id = String(Date.now())
  const path = 'copies/' + id + '.txt'
  const copies = await listCopies()
  await fs.writeText(path, text)
  try {
    await storage.set('copies', [{ id, name }, ...copies])
  } catch (error) {
    await fs.remove(path).catch(() => {})
    throw error
  }
}
