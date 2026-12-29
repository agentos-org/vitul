import { host, storage } from '@litevar/vitul-mp'
import { Tool } from 'opentool-ts/opentool-tool'

export class Notes extends Tool {
  async call(method: string, params: Record<string, unknown> = {}) {
    const notes = (await storage.get<string[]>('notes')) ?? []
    if (method === 'notes_list') return { notes }
    if (method === 'notes_add') {
      const text = typeof params.text === 'string' ? params.text.trim() : ''
      if (!text || text.length > 500 || notes.length >= 100)
        return { error: 'invalid_note' }
      notes.unshift(text)
    } else if (method === 'notes_remove') {
      // Only the user interface can delete a note.
      const index = notes.indexOf(String(params.text))
      if (index === -1) return { error: 'not_found' }
      notes.splice(index, 1)
    } else {
      return { error: 'unknown_function' }
    }
    await storage.set('notes', notes)
    // Chat can add a note while the page is closed. Share only the count.
    await host.setRecentStatus(notes.length ? `📝 ${notes.length}` : null)
    return { notes }
  }
}
