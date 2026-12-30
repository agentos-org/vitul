import { useState } from 'react'
import { getLanguage, type FileSelection } from '@litevar/vitul-mp'
import { pickFiles } from '@litevar/vitul-mp/wechat'
import {
  Button,
  Navigator,
  ScrollView,
  Text,
  View,
  usePageShow
} from '@litevar/vitul-mp/wechat/react'
import { listCopies, type Copy } from './copies'

export default function Files() {
  const zh = getLanguage().startsWith('zh')
  const [copies, setCopies] = useState<Copy[]>([])
  const [picked, setPicked] = useState<FileSelection[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  usePageShow(() => {
    void listCopies()
      .then(setCopies)
      .catch((e) => setError(String(e)))
  })
  async function choose() {
    setBusy(true)
    setError('')
    try {
      const files = await pickFiles(8)
      if (files.length) setPicked(files)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <View className="notebook">
      <View className="section">
        <Text className="label">VITUL / FILES</Text>
        <View className="heading">{zh ? '我的文件' : 'My files'}</View>
        <View className="file-intro">
          <Text>
            {zh
              ? '从聊天导入文本，在这里编辑副本。原文件会保留。'
              : 'Import text and edit a copy. The original stays unchanged.'}
          </Text>
          <Button className="file-primary" disabled={busy} onClick={choose}>
            {zh ? '选择文件' : 'Choose files'}
          </Button>
          <Text className="file-meta">
            TXT · MD · JSON · CSV　 /　 8 × 512 KiB
          </Text>
        </View>
        {error && <View className="error">{error}</View>}
        {!!picked.length && (
          <View className="file-list">
            <Text className="label">
              {zh ? '本次导入' : 'Imported this session'}
            </Text>
            {picked.map((f) => (
              <Navigator
                key={f.handle}
                className="file-link"
                url={
                  '/editor/text/index?handle='
                  + f.handle
                  + '&name='
                  + encodeURIComponent(f.name)
                }
              >
                <Text className="note">{f.name}</Text>
                <Text>›</Text>
              </Navigator>
            ))}
          </View>
        )}
        <View className="file-list">
          <Text className="label">
            {zh ? '已保存的副本' : 'Saved copies'} · {copies.length}
          </Text>
          {!copies.length && (
            <View className="hint">
              {zh
                ? '编辑后保存的文件会出现在这里。'
                : 'Copies you save appear here.'}
            </View>
          )}
          <ScrollView scrollY className="file-scroll">
            {copies.map((f) => (
              <Navigator
                className="file-link"
                key={f.id}
                url={'/editor/text/index?copy=' + f.id}
              >
                <Text className="note">{f.name}</Text>
                <Text>›</Text>
              </Navigator>
            ))}
          </ScrollView>
        </View>
      </View>
    </View>
  )
}
