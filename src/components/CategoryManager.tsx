import { useRef, useState } from 'react'

import { categoryNameKey, type SaveCategory } from '@/lib/categories'
import { CATEGORIES } from '@/lib/constants'
import { uid } from '@/lib/format'
import type { CategoryRecord, EntryKind, ExpenseCategory } from '@/lib/types'
import { CategoryIcon, IconChevronRight, IconPlus } from './Icons'

export interface CategoryProps {
  categories: readonly ExpenseCategory[]
  onSaveCategory: SaveCategory
}

export function CategoryManager({ categories, onSaveCategory, onAdded, personal = false, entryKind }: CategoryProps & {
  personal?: boolean
  entryKind?: EntryKind
  onAdded?: (id: string) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('other')
  const [kind, setKind] = useState<EntryKind>(entryKind ?? 'expense')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const current = categories.find(c => c.id === editing)
  const visible = categories.filter(c => !entryKind || (c.kind ?? 'expense') === entryKind)
  const archived = visible.filter(c => c.archived)

  const edit = (category?: ExpenseCategory) => {
    setEditing(category?.id ?? 'new')
    setIcon(category?.icon ?? category?.id ?? (entryKind === 'income' ? 'salary' : 'other'))
    setKind(category?.kind ?? entryKind ?? 'expense')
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
    if (current) return void save(current.id, { icon })
    const same = categories.find(c => (c.kind ?? 'expense') === kind && categoryNameKey(c.name) === categoryNameKey(clean))
    if (same) {
      setError(same.archived ? '同じ名前が「削除したカテゴリ」にあります。復元して使えます。' : '同じ名前のカテゴリがあります。')
      return
    }
    void save('custom_' + uid(), { name: clean, icon, kind, archived: false })
  }

  return (
    <div className="category-manager" ref={root}>
      <p className="sub">{personal ? '変更は自分の家計簿だけに反映されます。' : '変更はふたりに反映されます。'}削除しても過去の記録と集計は残ります。</p>
      {editing === null ? (
        <>
          <button className="new-category" type="button" onClick={() => edit()} disabled={saving}>
            <IconPlus /> カテゴリを追加
          </button>
          {visible.filter(c => !c.archived).map(c => (
            <button className="category-option" key={c.id} type="button" onClick={() => edit(c)} disabled={saving}>
              <span className="category-icon" style={{ color: c.color }}><CategoryIcon id={c.id} icon={c.icon} /></span>
              <span>
                {c.name}{!entryKind && c.kind === 'income' && <small>　収入</small>}
                {c.id.startsWith('custom_') && CATEGORIES.some(base => categoryNameKey(c.name) === categoryNameKey(base.name)) && <small>（追加分）</small>}
              </span>
              <IconChevronRight />
            </button>
          ))}
          {archived.length > 0 && (
            <details className="archived-categories">
              <summary>削除したカテゴリ（{archived.length}）</summary>
              {archived.map(c => (
                <div key={c.id} className="category-option">
                  <span className="category-icon" style={{ color: c.color }}><CategoryIcon id={c.id} icon={c.icon} /></span>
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
              <input type="text" id="category-name" value={name} maxLength={24} placeholder="例：ライブ代" autoComplete="off"
                onChange={e => setName(e.target.value)} />
            </div>
          )}
          {!current && !entryKind && (
            <div className="static-options mb-3" role="group" aria-label="カテゴリの種類">
              {(['expense', 'income'] as const).map(value => (
                <label key={value}>
                  <input type="radio" className="sr-only" name="category-kind" checked={kind === value}
                    onChange={() => setKind(value)} />
                  <span>{value === 'expense' ? '支出' : '収入'}</span>
                </label>
              ))}
            </div>
          )}
          <div className="category-tools">アイコン<span>{CATEGORIES.find(c => c.id === icon)?.name}</span></div>
          <div className="icon-choices" role="group" aria-label="アイコンを選択">
            {CATEGORIES.map(choice => (
              <button type="button" key={choice.id} aria-label={choice.name + 'のアイコン'} title={choice.name}
                aria-pressed={icon === choice.id} onClick={() => setIcon(choice.id)}>
                <CategoryIcon id={choice.id} />
              </button>
            ))}
          </div>
          {current && !current.id.startsWith('custom_') && (
            <button type="button" className="reset-icon" onClick={() => setIcon(current.id)}>標準アイコンに戻す</button>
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
