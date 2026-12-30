import { useState } from 'react'
import {
  callOpenTool,
  capabilities,
  file,
  fs,
  getLanguage
} from '@litevar/vitul-mp'
import { shareFile } from '@litevar/vitul-mp/wechat'
import {
  Button,
  Input,
  Picker,
  Text,
  Textarea,
  View,
  usePageLoad
} from '@litevar/vitul-mp/wechat/react'
import { listCopies, saveCopy } from './copies'
import './editor.css'

const formats = ['txt', 'md', 'csv', 'json']

export default function Editor() {
  const zh = getLanguage().startsWith('zh')
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [format, setFormat] = useState(0)
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  usePageLoad(async ({ params }) => {
    try {
      let title: string
      if (params.handle) {
        title = params.name
        setText(await file.readText(params.handle))
      } else if (params.copy) {
        const copy = (await listCopies()).find((f) => f.id === params.copy)
        if (!copy) throw Error('copy_not_found')
        title = copy.name
        setText(await fs.readText('copies/' + copy.id + '.txt'))
      } else {
        const result = await callOpenTool<{ notes: string[] }>('notes_list')
        const note = result.notes[Number(params.note)]
        if (note === undefined) throw Error('note_not_found')
        title = 'note.txt'
        setText(note)
      }
      const dot = title.lastIndexOf('.')
      setName(title.slice(0, dot))
      setFormat(
        Math.max(0, formats.indexOf(title.slice(dot + 1).toLowerCase()))
      )
      setReady(true)
    } catch (error) {
      setMessage(String(error))
    }
  })
  const disabled = busy || !ready || !name.trim()
  async function run(action: 'copy' | 'save' | 'share') {
    const title = name.trim() + '.' + formats[format]
    setMessage('')
    setBusy(true)
    try {
      if (action === 'copy') {
        await saveCopy(title, text)
        setMessage(zh ? '已保存到「文件」' : 'Copy saved to Files')
      } else {
        const result =
          action === 'share'
            ? await shareFile(title, text)
            : await file.save(title, text)
        if (result) setMessage(zh ? '已导出副本' : 'Copy exported')
      }
    } catch (error) {
      setMessage(String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <View className="notebook">
      <View className="section editor">
        <Text className="label">VITUL / EDITOR</Text>
        <View className="heading">{zh ? '编辑副本' : 'Edit a copy'}</View>
        <View className="editor-name">
          <Input
            className="draft"
            value={name}
            disabled={!ready || busy}
            maxlength={120}
            placeholder={zh ? '文件名' : 'File name'}
            onInput={(e) => setName(e.detail.value)}
          />
          <Picker
            range={formats}
            value={format}
            disabled={!ready || busy}
            onChange={(e) => setFormat(Number(e.detail.value))}
          >
            <Text className="editor-format">.{formats[format]} ▾</Text>
          </Picker>
        </View>
        <Textarea
          className="editor-text"
          maxlength={-1}
          value={text}
          disabled={!ready || busy}
          onInput={(e) => {
            setText(e.detail.value)
            setMessage('')
          }}
        />
        <Text className="file-meta">
          {zh ? '字符' : 'Characters'} · {text.length}
        </Text>
        <Button
          className="file-primary"
          disabled={disabled}
          onClick={() => run('copy')}
        >
          {zh ? '保存副本' : 'Save a copy'}
        </Button>
        <View className="editor-actions">
          {capabilities.fileSave && (
            <Button
              className="editor-action"
              disabled={disabled}
              onClick={() => run('save')}
            >
              {zh ? '下载文件' : 'Download'}
            </Button>
          )}
          <Button
            className="editor-action"
            disabled={disabled}
            onClick={() => run('share')}
          >
            {zh ? '转发到聊天' : 'Share to chat'}
          </Button>
        </View>
        {!!message && <View className="editor-status">{message}</View>}
      </View>
    </View>
  )
}
