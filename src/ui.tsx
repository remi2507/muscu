/** Composants d'interface partagés. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { formatNumber, parseNumber } from './logic'
import { newId, type Data, type Exercise } from './model'
import { upsert, useData } from './store'

// --- Navigation par ancre, pour garder le geste « retour » de l'iPhone ---

const onHash = (listener: () => void) => {
  addEventListener('hashchange', listener)
  return () => removeEventListener('hashchange', listener)
}
export const useRoute = (): string[] =>
  useSyncExternalStore(onHash, () => location.hash).replace(/^#\/?/, '').split('/')
export const go = (path: string): void => void (location.hash = `#/${path}`)
export const replaceRoute = (path: string): void => location.replace(`#/${path}`)

export function Page({ title, back, action, children }: {
  title: string
  back?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <main>
      {back !== undefined && <a className="back" href={`#/${back}`}>‹ Retour</a>}
      <header className="page-head">
        <h1>{title}</h1>
        {action}
      </header>
      {children}
    </main>
  )
}

export function Sheet({ title, onClose, children }: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet">
        <header className="page-head">
          <h2>{title}</h2>
          <button className="text" onClick={onClose}>Fermer</button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Confirm({ title, text, label, onConfirm, onClose }: {
  title: string
  text: string
  label: string
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p>{text}</p>
      <button className="danger" onClick={() => { onClose(); onConfirm() }}>{label}</button>
    </Sheet>
  )
}

export function Field({ label, value, onChange, type = 'text', placeholder, list }: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
  list?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        list={list}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

/** Champ numérique : clavier numérique, virgule ou point, vide autorisé. */
export function NumberField({ label, value, onChange, integer = false, max }: {
  label: string
  value: number | null
  onChange: (value: number | null) => void
  integer?: boolean
  max?: number
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      className="number"
      aria-label={label}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={draft ?? formatNumber(value).replace(/\s/g, '')}
      placeholder="–"
      autoComplete="off"
      onFocus={(e) => e.target.select()}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        const text = e.target.value
        const parsed = parseNumber(text)
        if (parsed === undefined || (integer && parsed !== null && !Number.isInteger(parsed))) return
        setDraft(text)
        onChange(parsed !== null && max !== undefined ? Math.min(max, parsed) : parsed)
      }}
    />
  )
}

export function Stepper({ label, onStep }: { label: string; onStep: (direction: 1 | -1) => void }) {
  return (
    <div className="stepper">
      <button aria-label={`Moins de ${label}`} onClick={() => onStep(-1)}>−</button>
      <span>{label}</span>
      <button aria-label={`Plus de ${label}`} onClick={() => onStep(1)}>+</button>
    </div>
  )
}

export function Segments<T extends string>({ label, options, value, onChange }: {
  label: string
  options: [T, string][]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>
      ))}
    </div>
  )
}

export const formatDate = (time: number, options: Intl.DateTimeFormatOptions = {}): string =>
  new Date(time).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...options })

export const plural = (n: number, word: string): string =>
  `${formatNumber(n)} ${word.split(' ').map((w) => (n >= 2 ? `${w}s` : w)).join(' ')}`

export const exerciseName = (data: Data, id: string): string =>
  data.exercises.find((e) => e.id === id)?.name ?? 'Exercice supprimé'

export const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })

/** Création ou modification d'un exercice. Seul le nom est obligatoire. */
export function ExerciseForm({ exercise, initialName = '', onSaved }: {
  exercise?: Exercise
  initialName?: string
  onSaved: (id: string) => void
}) {
  const data = useData()
  const [name, setName] = useState(exercise?.name ?? initialName)
  const [group, setGroup] = useState(exercise?.group ?? '')
  const clean = name.trim()
  const twin = data.exercises.find((e) => e.id !== exercise?.id && byName(e, { name: clean }) === 0)
  const groups = [...new Set(data.exercises.map((e) => e.group).filter(Boolean))].sort()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!clean || twin) return
        const id = exercise?.id ?? newId()
        upsert('exercises', { id, name: clean, group: group.trim(), archived: exercise?.archived ?? false })
        onSaved(id)
      }}
    >
      <Field label="Nom" value={name} onChange={setName} placeholder="Développé couché" />
      <Field label="Groupe musculaire (facultatif)" value={group} onChange={setGroup} placeholder="Pectoraux" list="groups" />
      <datalist id="groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
      {twin && <p className="muted">« {twin.name} » existe déjà{twin.archived ? ' dans les exercices archivés' : ''}.</p>}
      <button className="primary" disabled={!clean || !!twin}>{exercise ? 'Enregistrer' : 'Créer l’exercice'}</button>
    </form>
  )
}

/** Choix d'un exercice dans la liste, ou création immédiate. */
export function ExercisePicker({ title, exclude = [], onPick, onClose }: {
  title: string
  exclude?: string[]
  onPick: (id: string) => void
  onClose: () => void
}) {
  const data = useData()
  const available = data.exercises.filter((e) => !e.archived && !exclude.includes(e.id)).sort(byName)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(available.length === 0)
  const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const found = available.filter((e) => normalize(`${e.name} ${e.group}`).includes(normalize(search)))
  return (
    <Sheet title={creating ? 'Nouvel exercice' : title} onClose={onClose}>
      {creating ? (
        <ExerciseForm initialName={search} onSaved={onPick} />
      ) : (
        <>
          <Field label="Rechercher" value={search} onChange={setSearch} />
          <ul className="list">
            {found.map((e) => (
              <li key={e.id}>
                <button className="row" onClick={() => onPick(e.id)}>
                  <span>{e.name}</span>
                  <span className="muted">{e.group}</span>
                </button>
              </li>
            ))}
          </ul>
          <button className="secondary" onClick={() => setCreating(true)}>+ Nouvel exercice</button>
        </>
      )}
    </Sheet>
  )
}
