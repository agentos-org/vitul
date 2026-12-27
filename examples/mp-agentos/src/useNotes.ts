import { useEffect, useState } from 'react'

export function useNotes(
  callOpenTool: <T>(
    method: string,
    params?: Record<string, unknown>
  ) => Promise<T>
) {
  const [notes, setNotes] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function run(method: string, text?: string) {
    setPending(true)
    try {
      const result = await callOpenTool<{ notes: string[] }>(
        method,
        text ? { text } : {}
      )
      setNotes(result.notes)
      if (method === 'notes_add') setDraft('')
      setError('')
    } catch (e) {
      setError(String(e))
    } finally {
      setPending(false)
    }
  }
  useEffect(() => {
    void run('notes_list')
  }, [])

  const add = () => {
    if (!pending && draft.trim()) void run('notes_add', draft)
  }
  const remove = (text: string) => {
    if (!pending) void run('notes_remove', text)
  }
  return { notes, draft, setDraft, pending, error, add, remove }
}
