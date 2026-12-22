/** Programmes (macrocycles), mésocycles, séances types et exercices. */
import { useState } from 'react'
import { newId, type Meso, type Program, type Template } from './model'
import { remove, update, upsert, useData } from './store'
import {
  byName, Confirm, ExerciseForm, ExercisePicker, exerciseName, Field, formatDate, go, NumberField,
  Page, plural, replaceRoute, Sheet, Stepper,
} from './ui'

const blankMeso = (programId: string, order: number): Meso => ({
  id: newId(), programId, name: `Mésocycle ${order + 1}`, order, plannedRotations: null, rotation: 1, templates: [],
})

const copyMeso = (meso: Meso, programId: string, order: number, name: string): Meso => ({
  ...meso,
  id: newId(),
  programId,
  order,
  name,
  rotation: 1,
  templates: meso.templates.map((t) => ({ ...t, id: newId(), items: t.items.map((i) => ({ ...i })) })),
})

const parseDay = (day: string) => new Date(`${day}T12:00`).getTime()

export function ProgramsScreen() {
  const { programs, mesos, settings } = useData()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const sorted = [...programs].sort((a, b) => b.createdAt - a.createdAt)
  const row = (p: Program) => (
    <li key={p.id}>
      <a className="row" href={`#/programme/${p.id}`}>
        <span>{p.name}</span>
        <span className="muted">
          {p.id === settings.activeProgramId ? 'Actif' : plural(mesos.filter((m) => m.programId === p.id).length, 'mésocycle')}
        </span>
      </a>
    </li>
  )
  const archived = sorted.filter((p) => p.archived)
  return (
    <Page title="Programmes" action={<a className="text" href="#/exercices">Exercices</a>}>
      {!programs.length && <p>Un programme regroupe tes mésocycles. Chaque mésocycle contient les séances de ta rotation, par exemple Push, Pull, Legs.</p>}
      <ul className="list">{sorted.filter((p) => !p.archived).map(row)}</ul>
      <button className="primary" onClick={() => setCreating(true)}>+ Nouveau programme</button>
      {archived.length > 0 && <><h2>Archivés</h2><ul className="list">{archived.map(row)}</ul></>}
      {creating && (
        <Sheet title="Nouveau programme" onClose={() => setCreating(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              const id = newId()
              const meso = blankMeso(id, 0)
              update((d) => ({
                programs: [...d.programs, {
                  id, name: name.trim(), goal: '', startDate: '', endDate: '',
                  currentMesoId: meso.id, archived: false, createdAt: Date.now(),
                }],
                mesos: [...d.mesos, meso],
                settings: { ...d.settings, activeProgramId: d.settings.activeProgramId ?? id },
              }))
              go(`programme/${id}`)
            }}
          >
            <Field label="Nom" value={name} onChange={setName} placeholder="PPL prise de masse" />
            <button className="primary" disabled={!name.trim()}>Créer le programme</button>
          </form>
        </Sheet>
      )}
    </Page>
  )
}

export function ProgramScreen({ id }: { id: string }) {
  const data = useData()
  const program = data.programs.find((p) => p.id === id)
  if (!program) return <Page title="Programme introuvable" back="programmes">{null}</Page>
  const mesos = data.mesos.filter((m) => m.programId === id).sort((a, b) => a.order - b.order)
  const active = data.settings.activeProgramId === id
  const save = (patch: Partial<Program>) => upsert('programs', { ...program, ...patch })
  const nextOrder = (mesos.at(-1)?.order ?? -1) + 1

  const duplicate = () => {
    const copyId = newId()
    const copies = mesos.map((m) => copyMeso(m, copyId, m.order, m.name))
    update((d) => ({
      programs: [...d.programs, {
        ...program, id: copyId, name: `${program.name} (copie)`, startDate: '', endDate: '',
        currentMesoId: copies[0]?.id ?? null, archived: false, createdAt: Date.now(),
      }],
      mesos: [...d.mesos, ...copies],
    }))
    go(`programme/${copyId}`)
  }
  const activate = (activeProgramId: string | null, archived: boolean) =>
    update((d) => ({
      programs: d.programs.map((p) => (p.id === id ? { ...p, archived } : p)),
      settings: { ...d.settings, activeProgramId },
    }))

  return (
    <Page title={program.name} back="programmes" action={active && <span className="muted">Actif</span>}>
      {!active && <button className="primary" onClick={() => activate(id, false)}>Activer ce programme</button>}
      <h2>Mésocycles</h2>
      <ul className="list">
        {mesos.map((m) => (
          <li key={m.id}>
            <a className="row" href={`#/meso/${m.id}`}>
              <span>{m.name}</span>
              <span className="muted">
                {m.id === program.currentMesoId
                  ? `En cours · rotation ${m.rotation}${m.plannedRotations ? ` / ${m.plannedRotations}` : ''}`
                  : plural(m.templates.length, 'séance')}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <button
        className="secondary"
        onClick={() => {
          const meso = blankMeso(id, nextOrder)
          update((d) => ({
            mesos: [...d.mesos, meso],
            programs: d.programs.map((p) => (p.id === id && !p.currentMesoId ? { ...p, currentMesoId: meso.id } : p)),
          }))
          go(`meso/${meso.id}`)
        }}
      >
        + Nouveau mésocycle
      </button>
      <h2>Détails</h2>
      <Field label="Nom" value={program.name} onChange={(name) => save({ name })} />
      <Field label="Objectif (facultatif)" value={program.goal} onChange={(goal) => save({ goal })} placeholder="Prise de masse" />
      <div className="pair">
        <Field label="Début" type="date" value={program.startDate} onChange={(startDate) => save({ startDate })} />
        <Field label="Fin" type="date" value={program.endDate} onChange={(endDate) => save({ endDate })} />
      </div>
      {program.startDate && program.endDate && program.endDate < program.startDate && (
        <p className="muted">La fin est avant le début ({formatDate(parseDay(program.startDate))}).</p>
      )}
      <button className="secondary" onClick={duplicate}>Dupliquer le programme</button>
      {!program.archived && (
        <button
          className="text quiet"
          onClick={() => {
            activate(active ? null : data.settings.activeProgramId, true)
            go('programmes')
          }}
        >
          Archiver le programme
        </button>
      )}
    </Page>
  )
}

export function MesoScreen({ id }: { id: string }) {
  const data = useData()
  const [deleting, setDeleting] = useState(false)
  const meso = data.mesos.find((m) => m.id === id)
  const program = data.programs.find((p) => p.id === meso?.programId)
  if (!meso || !program) return <Page title="Mésocycle introuvable" back="programmes">{null}</Page>
  const current = program.currentMesoId === id
  const save = (patch: Partial<Meso>) => upsert('mesos', { ...meso, ...patch })
  const saveTemplate = (template: Template) =>
    save({ templates: meso.templates.map((t) => (t.id === template.id ? template : t)) })
  const used = data.sessions.some((s) => s.mesoId === id)

  return (
    <Page title={meso.name} back={`programme/${program.id}`} action={current && <span className="muted">En cours</span>}>
      {!current && (
        <button className="primary" onClick={() => upsert('programs', { ...program, currentMesoId: id })}>
          Commencer ce mésocycle
        </button>
      )}
      <p className="muted">Les séances ci-dessous forment une rotation. Quand elles sont toutes faites ou passées, la rotation suivante commence.</p>
      {meso.templates.map((t, i) => (
        <TemplateCard
          key={t.id}
          template={t}
          onChange={saveTemplate}
          onMoveUp={i ? () => {
            const templates = meso.templates.filter((x) => x.id !== t.id)
            templates.splice(i - 1, 0, t)
            save({ templates })
          } : undefined}
          onRemove={() => save({ templates: meso.templates.filter((x) => x.id !== t.id) })}
        />
      ))}
      <button
        className="secondary"
        onClick={() => save({ templates: [...meso.templates, { id: newId(), name: `Séance ${meso.templates.length + 1}`, items: [] }] })}
      >
        + Ajouter une séance
      </button>
      <h2>Détails</h2>
      <Field label="Nom" value={meso.name} onChange={(name) => save({ name })} />
      <div className="line">
        <span>Rotation en cours : {meso.rotation}</span>
        <Stepper label="rotation" onStep={(d) => save({ rotation: Math.max(1, meso.rotation + d) })} />
      </div>
      <div className="line">
        <span>Rotations prévues (repère)</span>
        <NumberField label="Rotations prévues" integer value={meso.plannedRotations} onChange={(n) => save({ plannedRotations: n || null })} />
      </div>
      <button
        className="secondary"
        onClick={() => {
          const order = Math.max(...data.mesos.filter((m) => m.programId === program.id).map((m) => m.order)) + 1
          const copy = copyMeso(meso, program.id, order, `Mésocycle ${order + 1}`)
          upsert('mesos', copy)
          go(`meso/${copy.id}`)
        }}
      >
        Dupliquer le mésocycle
      </button>
      {!used && !current && <button className="text quiet" onClick={() => setDeleting(true)}>Supprimer le mésocycle</button>}
      {deleting && (
        <Confirm
          title="Supprimer le mésocycle ?"
          text="Aucune séance n’y est enregistrée. Ses séances types seront effacées."
          label="Supprimer"
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            remove('mesos', id)
            replaceRoute(`programme/${program.id}`)
          }}
        />
      )}
    </Page>
  )
}

function TemplateCard({ template, onChange, onMoveUp, onRemove }: {
  template: Template
  onChange: (template: Template) => void
  onMoveUp?: () => void
  onRemove: () => void
}) {
  const data = useData()
  const [picking, setPicking] = useState(false)
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const { items } = template
  const setItems = (next: Template['items']) => onChange({ ...template, items: next })
  const editIndex = items.findIndex((i) => i.exerciseId === editing)
  const swap = (from: number, to: number) => {
    const next = [...items]
    next.splice(to, 0, ...next.splice(from, 1))
    setItems(next)
  }
  return (
    <section className="entry" aria-label={template.name}>
      <header className="page-head">
        <input
          className="title-input"
          aria-label="Nom de la séance"
          value={template.name}
          onChange={(e) => onChange({ ...template, name: e.target.value })}
        />
        <button className="text" aria-label={`Options de ${template.name}`} onClick={() => setMenu(true)}>•••</button>
      </header>
      <ul className="list">
        {items.map((item) => (
          <li key={item.exerciseId}>
            <button className="row" onClick={() => setEditing(item.exerciseId)}>
              <span>{exerciseName(data, item.exerciseId)}</span>
              <span className="muted">{plural(item.sets, 'série')}</span>
            </button>
          </li>
        ))}
      </ul>
      <button className="text add-set" onClick={() => setPicking(true)}>+ Ajouter un exercice</button>
      {picking && (
        <ExercisePicker
          title="Ajouter un exercice"
          exclude={items.map((i) => i.exerciseId)}
          onClose={() => setPicking(false)}
          onPick={(exerciseId) => {
            setItems([...items, { exerciseId, sets: 3 }])
            setPicking(false)
          }}
        />
      )}
      {editIndex >= 0 && (
        <Sheet title={exerciseName(data, items[editIndex].exerciseId)} onClose={() => setEditing(null)}>
          <div className="line">
            <span>{plural(items[editIndex].sets, 'série')}</span>
            <Stepper
              label="séries"
              onStep={(d) => setItems(items.map((i, n) => (n === editIndex ? { ...i, sets: Math.max(1, i.sets + d) } : i)))}
            />
          </div>
          {editIndex > 0 && <button className="secondary" onClick={() => swap(editIndex, editIndex - 1)}>Monter</button>}
          {editIndex < items.length - 1 && <button className="secondary" onClick={() => swap(editIndex, editIndex + 1)}>Descendre</button>}
          <button className="danger" onClick={() => { setEditing(null); setItems(items.filter((_, n) => n !== editIndex)) }}>
            Retirer de la séance
          </button>
        </Sheet>
      )}
      {menu && (
        <Sheet title={template.name} onClose={() => setMenu(false)}>
          {onMoveUp && <button className="secondary" onClick={() => { onMoveUp(); setMenu(false) }}>Monter dans la rotation</button>}
          <p className="muted">Retirer la séance ne touche pas à l’historique.</p>
          <button className="danger" onClick={() => { setMenu(false); onRemove() }}>Retirer de la rotation</button>
        </Sheet>
      )}
    </section>
  )
}

export function ExercisesScreen() {
  const data = useData()
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const exercise = data.exercises.find((e) => e.id === editing)
  const used =
    data.sessions.some((s) => s.entries.some((e) => e.exerciseId === editing)) ||
    data.mesos.some((m) => m.templates.some((t) => t.items.some((i) => i.exerciseId === editing)))
  const list = (archived: boolean) => (
    <ul className="list">
      {data.exercises.filter((e) => e.archived === archived).sort(byName).map((e) => (
        <li key={e.id}>
          <button className="row" onClick={() => setEditing(e.id)}>
            <span>{e.name}</span><span className="muted">{e.group}</span>
          </button>
        </li>
      ))}
    </ul>
  )
  return (
    <Page title="Exercices" back="programmes">
      {!data.exercises.length && <p>Ta liste est vide. Ajoute tes exercices ici ou directement pendant une séance.</p>}
      {list(false)}
      <button className="primary" onClick={() => setEditing('new')}>+ Nouvel exercice</button>
      {data.exercises.some((e) => e.archived) && <><h2>Archivés</h2>{list(true)}</>}
      {editing && (
        <Sheet title={exercise ? 'Modifier l’exercice' : 'Nouvel exercice'} onClose={() => setEditing(null)}>
          <ExerciseForm exercise={exercise} onSaved={() => setEditing(null)} />
          {exercise && (
            <button
              className="text quiet"
              onClick={() => {
                setEditing(null)
                if (used || exercise.archived) upsert('exercises', { ...exercise, archived: !exercise.archived })
                else remove('exercises', exercise.id)
              }}
            >
              {exercise.archived ? 'Remettre dans la liste' : used ? 'Archiver (l’historique est gardé)' : 'Supprimer l’exercice'}
            </button>
          )}
        </Sheet>
      )}
    </Page>
  )
}
