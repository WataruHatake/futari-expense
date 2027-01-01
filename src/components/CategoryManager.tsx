import { useRef, useState } from 'react'

import { categoryNameKey, inputCategories, isCustomCategory, mergedExpense, type SaveCategory } from '@/lib/categories'
import { CATEGORIES, CATEGORY_ICONS } from '@/lib/constants'
import { uid } from '@/lib/format'
import type { CategoryRecord, EntryKind, ExpenseCategory } from '@/lib/types'
import { CategoryIcon, IconChevronRight, IconPlus } from './Icons'

export interface CategoryProps {
  categories: readonly ExpenseCategory[]
  onSaveCategory: SaveCategory
}

const defaultIcon = (kind: EntryKind) => kind === 'income' ? 'salary' : 'other'

function IconPicker({ kind, icon, onSelect }: { kind: EntryKind; icon: string; onSelect: (icon: string) => void }) {
  const selected = CATEGORY_ICONS.find(c => c.id === icon)
  const income = kind === 'income'
  const grid = (type: EntryKind) => (
    <div className="icon-choices">
      {CATEGORY_ICONS.filter(c => (c.kind ?? 'expense') === type).map(choice => (
        <button type="button" key={choice.id} aria-label={choice.name + 'のアイコン'}
          aria-pressed={icon === choice.id} onClick={() => onSelect(choice.id)}>
          <span style={{ color: choice.color }}><CategoryIcon id={choice.id} /></span>
          {choice.name}
        </button>
      ))}
    </div>
  )
  return (
    <div role="group" aria-label="アイコンを選択">
      <div className="category-tools icon-heading">
        {income ? '収入' : '支出'}のアイコン
        <span aria-live="polite"><CategoryIcon id={icon} />{selected?.name}</span>
      </div>
      {grid(kind)}
      <details className="more-icons" key={kind}>
        <summary>{income ? '支出' : '収入'}のアイコンも見る</summary>
        {grid(income ? 'expense' : 'income')}
      </details>
    </div>
  )
}

export function CategoryManager({ categories, onSaveCategory, onAdded, onReturn, personal = false, entryKind }: CategoryProps & {
  personal?: boolean
  entryKind?: EntryKind
  onAdded?: (id: string) => void
  onReturn?: () => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [pickedIcon, setIcon] = useState('')
  const [kind, setKind] = useState<EntryKind>(entryKind ?? 'expense')
  const icon = pickedIcon || defaultIcon(kind)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const current = categories.find(c => c.id === editing)
  // Match the entry form when a new preset has the same name as an existing custom category.
  const kinds: EntryKind[] = entryKind ? [entryKind] : ['expense', 'income']
  const visible = categories.filter(c => kinds.includes(c.kind ?? 'expense'))
  const active = kinds.flatMap(type => inputCategories(visible, type, personal))
  const duplicates = visible.filter(c => !c.archived && !active.includes(c))
  const archived = visible.filter(c => c.archived)
  const standard = current && CATEGORIES.find(c =>
    (c.kind ?? 'expense') === kind && categoryNameKey(c.name) === categoryNameKey(current.name))

  const edit = (category?: ExpenseCategory) => {
    setEditing(category?.id ?? 'new')
    setIcon(category?.icon ?? category?.id ?? '')
    setKind(category?.kind ?? entryKind ?? 'expense')
    setName(category?.name ?? '')
    setError('')
    setConfirmDelete(false)
    if (!onReturn) root.current?.scrollIntoView({ block: 'start' })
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
    if (!clean) {
      nameField.current?.focus()
      return setError('カテゴリ名を入力してください。')
    }
    if (current) return void save(current.id, { icon })
    const merged = kind === 'expense' && mergedExpense(clean)
    if (merged && categoryNameKey(clean) !== categoryNameKey(merged.name)) {
      nameField.current?.focus()
      const archived = categories.find(c => c.id === merged.id)?.archived
      return setError(`「${clean}」は「${merged.name}」にまとめました。` +
        (archived ? '「削除したカテゴリ」から復元できます。' : `「${merged.name}」をお使いください。`))
    }
    const same = categories.find(c => (c.kind ?? 'expense') === kind && categoryNameKey(c.name) === categoryNameKey(clean))
    if (same) {
      nameField.current?.focus()
      setError(same.archived ? '同じ名前が「削除したカテゴリ」にあります。復元して使えます。' : '同じ名前のカテゴリがあります。')
      return
    }
    void save('custom_' + uid(), { name: clean, icon, kind, archived: false })
  }

  const option = (c: ExpenseCategory) => (
    <button className="category-option" key={c.id} type="button" onClick={() => edit(c)} disabled={saving}>
      <span className="category-icon" style={{ color: c.color }}><CategoryIcon id={c.id} icon={c.icon} /></span>
      <span>
        {c.name}{!entryKind && c.kind === 'income' && <small>　収入</small>}
        {duplicates.includes(c) && !isCustomCategory(c.id) && <small>（標準）</small>}
      </span>
      <IconChevronRight />
    </button>
  )

  const actions = (
    <div className="entry-actions category-actions">
      <button type="button" disabled={saving} className="dialog-action dialog-action-quiet"
        onClick={() => { setError(''); setEditing(null) }}>戻る</button>
      <button type="button" disabled={saving} className="dialog-action dialog-action-primary" onClick={submit}>
        {current ? '変更を保存' : '追加する'}
      </button>
    </div>
  )
  const message = saving ? <p className="small shrink-0" role="status">保存中…</p>
    : error && <p className="form-error shrink-0" role="alert">{error}</p>
  const manager = (
    <div className="category-manager" ref={root}>
      <p className="sub">{personal ? '変更は自分の家計簿だけに反映されます。' : '変更はふたりに反映されます。'}削除しても過去の記録と集計は残ります。</p>
      {editing === null ? (
        <>
          <button className="new-category" type="button" onClick={() => edit()} disabled={saving}>
            <IconPlus /> カテゴリを追加
          </button>
          {active.map(option)}
          {duplicates.length > 0 && (
            <details className="same-name-categories">
              <summary>同名のカテゴリ（{duplicates.length}）</summary>
              {duplicates.map(option)}
            </details>
          )}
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
              <input ref={nameField} type="text" id="category-name" value={name} maxLength={24}
                placeholder={kind === 'income' ? '例：原稿料' : '例：ライブ代'} autoComplete="off"
                onChange={e => { setName(e.target.value); setError('') }} />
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
          <IconPicker kind={kind} icon={icon} onSelect={setIcon} />
          {standard && (
            <button type="button" className="reset-icon" onClick={() => setIcon(standard.id)}>標準アイコンに戻す</button>
          )}
          {!onReturn && actions}
          {current && (
            <button type="button" className="dialog-action dialog-action-danger w-full mt-3"
              onClick={() => confirmDelete ? void save(current.id, { archived: true }) : setConfirmDelete(true)}>
              {confirmDelete ? 'もう一度押すと削除します' : 'このカテゴリを削除'}
            </button>
          )}
        </fieldset>
      )}
      {!onReturn && message}
    </div>
  )
  if (!onReturn) return manager

  // Keep the submit action in the dialog footer even when the icon grid scrolls.
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-0.5 py-0.5" id="sheet" key={editing ?? 'list'}>
        {manager}
      </div>
      {message}
      {editing === null ? (
        <button type="button" className="dialog-action dialog-action-quiet" onClick={onReturn} disabled={saving}>
          {entryKind === 'income' ? '収入' : '支出'}の入力に戻る
        </button>
      ) : actions}
    </>
  )
}
