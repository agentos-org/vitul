import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { callOpenTool } from '@litevar/vitul-mp-agentos'
import {
  MiniAppLayout,
  MiniAppHeader,
  MiniAppContent,
  MiniAppBottomBar,
  useMiniAppLayout
} from '@litevar/vitul-mp-agentos/react'
import '@litevar/vitul-mp-agentos/style.css'
import './style.css'

function Notebook() {
  const { locale } = useMiniAppLayout()
  const zh = locale.startsWith('zh')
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

  return (
    <MiniAppLayout>
      <MiniAppHeader title={zh ? '随手记' : 'Field notes'} />
      <MiniAppContent>
        <section>
          <span className="label">
            VITUL / {String(notes.length).padStart(2, '0')}
          </span>
          <h1>{zh ? '我的笔记' : 'My notes'}</h1>
          {error && <p role="alert">{error}</p>}
          {!notes.length && !error && (
            <p>
              {zh
                ? '写下今天的第一个想法。'
                : 'Capture your first thought below.'}
            </p>
          )}
          {notes.map((text, i) => (
            <article key={i}>
              <span>{text}</span>
              <button
                disabled={pending}
                onClick={() => run('notes_remove', text)}
                aria-label={zh ? '删除' : 'Delete'}
              >
                ×
              </button>
            </article>
          ))}
        </section>
      </MiniAppContent>
      <MiniAppBottomBar>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!pending && draft.trim()) void run('notes_add', draft)
          }}
        >
          <input
            value={draft}
            maxLength={500}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={zh ? '记一件事…' : 'Write a note…'}
            disabled={pending}
          />
          <button disabled={pending || !draft.trim()}>
            {zh ? '添加' : 'Add'}
          </button>
        </form>
      </MiniAppBottomBar>
    </MiniAppLayout>
  )
}
createRoot(document.getElementById('root')!).render(<Notebook />)
