// Test fixture for the paired Flutter integration test only.
import { defineTool, file, fs } from '@litevar/vitul-mp'
import { Notes } from '../src/notes'

const notes = new Notes()
defineTool(async ({ method, params }) => {
  if (method !== 'test_edit') return notes.call(method, params)
  const selected = await file.pick()
  if (!selected) return { error: 'cancelled' }
  const text = await file.readText(selected.handle)
  await fs.writeText('draft.txt', text + ' ✓')
  await file.writeText(selected.handle, await fs.readText('draft.txt'))
  return { saved: true }
})
