import { getLanguage } from '@litevar/vitul-mp'
import {
  View,
  Text,
  Input,
  Button,
  Navigator
} from '@litevar/vitul-mp/wechat/react'
import { useNotes } from '../useNotes'
import './style.css'

export default function Notebook() {
  const { notes, draft, setDraft, pending, error, add, remove } = useNotes()
  const zh = getLanguage().toLowerCase().startsWith('zh')
  return (
    <View className="notebook">
      <View className="section">
        <Text className="label">
          VITUL / {String(notes.length).padStart(2, '0')}
        </Text>
        <View className="heading">{zh ? '我的笔记' : 'My notes'}</View>
        {error && <View className="error">{error}</View>}
        {!notes.length && !error && (
          <View className="hint">
            {zh
              ? '写下今天的第一个想法。'
              : 'Capture your first thought below.'}
          </View>
        )}
        {notes.map((note, i) => (
          <View className="row" key={i}>
            <Navigator
              className="note-link"
              url={'/editor/text/index?note=' + i}
            >
              <Text className="note">{note}</Text>
            </Navigator>
            <Button
              disabled={pending}
              className="remove"
              onClick={() => remove(note)}
            >
              {zh ? '删除' : 'Delete'}
            </Button>
          </View>
        ))}
      </View>
      <View className="composer">
        <Input
          className="draft"
          value={draft}
          maxlength={500}
          placeholder={zh ? '记一件事…' : 'Write a note…'}
          disabled={pending}
          onInput={(e) => setDraft(e.detail.value)}
          onConfirm={add}
          confirmType="done"
        />
        <Button
          className="add"
          onClick={add}
          disabled={pending || !draft.trim()}
        >
          {zh ? '添加' : 'Add'}
        </Button>
      </View>
    </View>
  )
}
