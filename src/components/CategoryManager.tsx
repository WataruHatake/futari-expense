import { useRef, useState } from 'react'

import { isEmoji, type SaveCategory } from '@/lib/categories'
import { uid } from '@/lib/format'
import type { CategoryRecord, ExpenseCategory } from '@/lib/types'
import { CategoryIcon, IconChevronRight, IconPlus } from './Icons'

const emojiChoices = [
  '🏠', '🛒', '🍽️', '☕', '🍺', '🍰', '🚗', '🚃', '✈️', '⛽', '💡', '📱',
  '🧻', '👕', '💄', '💊', '🏥', '🐾', '🎁', '🎬', '🎮', '📚', '🏋️', '💰',
]

export interface CategoryProps {
  categories: readonly ExpenseCategory[]
  onSaveCategory: SaveCategory
}

export function CategoryManager({ categories, onSaveCategory, onAdded }: CategoryProps & {
  onAdded?: (id: string) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('🏠')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const current = categories.find(c => c.id === editing)
  const archived = categories.filter(c => c.archived)

  const edit = (category?: ExpenseCategory) => {
    setEditing(category?.id ?? 'new')
    setEmoji(category?.emoji ?? (category ? '' : '🏠'))
    setName(category?.name ?? '')
    setError('')
    setConfirmDelete(false)
    root.current?.scrollIntoView({ block: 'start' })
  }

  const save = async (id: string, change: Partial<CategoryRecord>) => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await onSaveCategory(id, change)
      setEditing(null)
      if (change.name) onAdded?.(id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'カテゴリを保存できませんでした。')
    } finally {
      setSaving(false)
    }
  }

  const submit = () => {
    const clean = name.trim()
    if (!clean) return setError('カテゴリ名を入力してください。')
    if ((emoji || !current || current.id.startsWith('custom_')) && !isEmoji(emoji)) return setError('絵文字を1つ選んでください。')
    if (current) return void save(current.id, { emoji })
    const same = categories.find(c => c.name.normalize('NFKC').toLowerCase() === clean.normalize('NFKC').toLowerCase())
    if (same) {
      setError(same.archived ? '同じ名前が「削除したカテゴリ」にあります。復元して使えます。' : '同じ名前のカテゴリがあります。')
      return
    }
    void save('custom_' + uid(), { name: clean, emoji, archived: false })
  }

  return (
    <div className="category-manager" ref={root}>
      <p className="sub">カテゴリの変更はふたりに反映されます。削除しても過去の支出と集計は残ります。</p>
      {editing === null ? (
        <>
          <button className="new-category" type="button" onClick={() => edit()} disabled={saving}>
            <IconPlus /> カテゴリを追加
          </button>
          {categories.filter(c => !c.archived).map(c => (
            <button className="category-option" key={c.id} type="button" onClick={() => edit(c)} disabled={saving}>
              <span className="category-icon" style={{ color: c.color }}><CategoryIcon id={c.id} emoji={c.emoji} /></span>
              <span>{c.name}</span>
              <IconChevronRight />
            </button>
          ))}
          {archived.length > 0 && (
            <details className="archived-categories">
              <summary>削除したカテゴリ（{archived.length}）</summary>
              {archived.map(c => (
                <div key={c.id} className="category-option">
                  <span className="category-icon" style={{ color: c.color }}><CategoryIcon id={c.id} emoji={c.emoji} /></span>
                  <span>{c.name}</span>
                  <button type="button" disabled={saving} aria-label={c.name + 'を復元'}
                    onClick={() => void save(c.id, { archived: false })}>復元</button>
                </div>
              ))}
            </details>
          )}
        </>
      ) : (
        <fieldset disabled={saving} className="category-editor">
          {current ? (
            <h3>{current.name}</h3>
          ) : (
            <div className="field">
              <label htmlFor="category-name">カテゴリ名</label>
              <input type="text" id="category-name" value={name} maxLength={24} placeholder="例：日用品"
                onChange={e => setName(e.target.value)} />
            </div>
          )}
          <div className="field emoji-field">
            <label htmlFor="category-emoji">絵文字</label>
            <input id="category-emoji" type="text" value={emoji} placeholder="＋" maxLength={40} autoComplete="off"
              onFocus={e => e.target.select()} onChange={e => setEmoji(e.target.value.trim())} />
            <span className="small">キーボードからも入力できます。</span>
          </div>
          <div className="emoji-choices" role="group" aria-label="絵文字を選択">
            {emojiChoices.map(choice => (
              <button type="button" key={choice} aria-pressed={emoji === choice} onClick={() => setEmoji(choice)}>
                {choice}
              </button>
            ))}
          </div>
          {current && !current.id.startsWith('custom_') && (
            <button type="button" className="reset-icon" onClick={() => setEmoji('')}>標準アイコンに戻す</button>
          )}
          <div className="entry-actions">
            <button type="button" className="dialog-action dialog-action-quiet"
              onClick={() => { setError(''); setEditing(null) }}>戻る</button>
            <button type="button" className="dialog-action dialog-action-primary" onClick={submit}>
              {current ? '変更を保存' : '追加する'}
            </button>
          </div>
          {current && (
            <button type="button" className="dialog-action dialog-action-danger w-full mt-3"
              onClick={() => confirmDelete ? void save(current.id, { archived: true }) : setConfirmDelete(true)}>
              {confirmDelete ? 'もう一度押すと削除します' : 'このカテゴリを削除'}
            </button>
          )}
        </fieldset>
      )}
      {saving && <p className="small" role="status">保存中…</p>}
      {error && <p className="err-text" role="alert">{error}</p>}
    </div>
  )
}
