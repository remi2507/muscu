/** Saisie d'une séance, correction d'une séance passée et résumé. */
import { useState } from 'react'
import {
  addSet, advanceRotation, buildEntry, doneSets, entriesAsItems, finishSession, formatNumber,
  lastNote, lastPerformance, newRecords, replaceExercise, sameItems, stepReps, stepRir, stepWeight,
  totals, updateSet,
} from './logic'
import { MAX_RIR, type Data, type Meso, type Session, type SessionEntry, type SetEntry } from './model'
import { getData, remove, update, upsert, useData } from './store'
import {
  Confirm, ExercisePicker, exerciseName, formatDate, go, NumberField, Page, plural, replaceRoute,
  Sheet, Stepper,
} from './ui'

const describeSets = (sets: SetEntry[]): string => {
  const sameWeight = sets.every((s) => s.weight === sets[0].weight)
  const reps = (s: SetEntry) => formatNumber(s.reps)
  const weight = (s: SetEntry) => (s.weight ? `${formatNumber(s.weight)} kg × ` : '')
  return sameWeight
    ? `${weight(sets[0])}${sets.map(reps).join(', ')}${sets[0].weight ? '' : ' reps'}`
    : sets.map((s) => weight(s) + reps(s)).join(' · ')
}

/** Applique une modification à la séance type du mésocycle, sans toucher aux séances passées. */
const updateTemplate = (d: Data, session: Session, change: (items: Meso['templates'][number]['items']) => Meso['templates'][number]['items']) =>
  d.mesos.map((m) =>
    m.id !== session.mesoId
      ? m
      : { ...m, templates: m.templates.map((t) => (t.id === session.templateId ? { ...t, items: change(t.items) } : t)) },
  )

export function SessionScreen({ id }: { id: string }) {
  const data = useData()
  const session = data.sessions.find((s) => s.id === id)
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  if (!session) return <Page title="Séance introuvable" back="">{null}</Page>

  const active = session.status === 'active'
  const sets = session.entries.flatMap((e) => e.sets)
  const current = sets.find((s) => s.id === selected) ?? (active ? sets.find((s) => !s.done) : undefined)
  const save = (next: Session) => upsert('sessions', next)
  const saveEntry = (entry: SessionEntry) =>
    save({ ...session, entries: session.entries.map((e) => (e.id === entry.id ? entry : e)) })

  const validate = (entry: SessionEntry, set: SetEntry) => {
    saveEntry(updateSet(entry, set.id, { done: true }))
    // On enchaîne sur la série suivante du même exercice, puis sur le reste de la séance.
    const after = entry.sets.slice(entry.sets.indexOf(set) + 1).find((s) => !s.done)
    setSelected(after?.id ?? null)
  }

  return (
    <Page
      title={session.name}
      back={active ? '' : 'historique'}
      action={active && <button className="text" onClick={() => setFinishing(true)}>Terminer</button>}
    >
      <p className="muted">
        {formatDate(session.start, { weekday: 'long' })}
        {session.rotation !== null && ` · Rotation ${session.rotation}`}
      </p>
      {session.entries.map((entry, index) => (
        <EntryCard
          key={entry.id}
          entry={entry}
          index={index}
          session={session}
          current={current}
          onSelect={setSelected}
          onChange={saveEntry}
          onValidate={(set) => validate(entry, set)}
        />
      ))}
      {!session.entries.length && <p>Ajoute un premier exercice pour commencer.</p>}
      <button className="secondary" onClick={() => setAdding(true)}>+ Ajouter un exercice</button>
      <label className="field">
        <span>Note de séance</span>
        <textarea rows={2} value={session.note} onChange={(e) => save({ ...session, note: e.target.value })} />
      </label>
      {active && <button className="primary" onClick={() => setFinishing(true)}>Terminer la séance</button>}
      <button className="text quiet" onClick={() => setDeleting(true)}>
        {active ? 'Abandonner la séance' : 'Supprimer la séance'}
      </button>

      {adding && (
        <ExercisePicker
          title="Ajouter un exercice"
          onClose={() => setAdding(false)}
          onPick={(exerciseId) => {
            save({ ...session, entries: [...session.entries, buildEntry(getData().sessions, exerciseId, 3)] })
            setAdding(false)
          }}
        />
      )}
      {finishing && <FinishSheet session={session} onClose={() => setFinishing(false)} />}
      {deleting && (
        <Confirm
          title={active ? 'Abandonner la séance ?' : 'Supprimer la séance ?'}
          text="Toutes ses séries seront effacées. Cette action est définitive."
          label={active ? 'Abandonner' : 'Supprimer'}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            remove('sessions', session.id)
            replaceRoute(active ? '' : 'historique')
          }}
        />
      )}
    </Page>
  )
}

function EntryCard({ entry, index, session, current, onSelect, onChange, onValidate }: {
  entry: SessionEntry
  index: number
  session: Session
  current: SetEntry | undefined
  onSelect: (id: string | null) => void
  onChange: (entry: SessionEntry) => void
  onValidate: (set: SetEntry) => void
}) {
  const data = useData()
  const [menu, setMenu] = useState(false)
  const name = exerciseName(data, entry.exerciseId)
  const previous = lastPerformance(data.sessions, entry.exerciseId, session.start)
  const note = lastNote(data.sessions, entry.exerciseId, session.start)
  return (
    <section className="entry" aria-label={name}>
      <header className="page-head">
        <h2>{name}</h2>
        <button className="text" aria-label={`Options de ${name}`} onClick={() => setMenu(true)}>•••</button>
      </header>
      <p className="muted">
        {previous.length ? `Dernière fois : ${describeSets(previous)}` : 'Première fois pour cet exercice'}
      </p>
      <div className="set head" aria-hidden="true">
        <span>Série</span><span>kg</span><span>Reps</span><span>RIR</span><span />
      </div>
      {entry.sets.map((set, i) =>
        set === current ? (
          <ActiveSet
            key={set.id}
            set={set}
            number={i + 1}
            onChange={(patch) => onChange(updateSet(entry, set.id, patch))}
            onValidate={() => onValidate(set)}
            onRemove={
              entry.sets.length > 1
                ? () => {
                    onChange({ ...entry, sets: entry.sets.filter((s) => s.id !== set.id) })
                    onSelect(null)
                  }
                : undefined
            }
          />
        ) : (
          <button
            key={set.id}
            className={`set ${set.done ? '' : 'todo'}`}
            aria-label={`Série ${i + 1}${set.done ? ', validée' : ''}, modifier`}
            onClick={() => onSelect(set.id)}
          >
            <span>{i + 1}</span>
            <span>{formatNumber(set.weight) || '–'}</span>
            <span>{formatNumber(set.reps) || '–'}</span>
            <span>{formatNumber(set.rir) || '–'}</span>
            <span className="muted">{set.done ? 'Validée' : ''}</span>
          </button>
        ),
      )}
      <button
        className="text add-set"
        onClick={() => {
          const next = addSet(entry)
          onChange(next)
          onSelect(next.sets.at(-1)!.id)
        }}
      >
        + Ajouter une série
      </button>
      <label className="notes">
        <span>Notes</span>
        <textarea rows={1} value={entry.note} onChange={(e) => onChange({ ...entry, note: e.target.value })} />
      </label>
      {note && <p className="muted last-note">Dernière note : {note}</p>}
      {menu && <EntryMenu entry={entry} index={index} session={session} onClose={() => setMenu(false)} />}
    </section>
  )
}

function ActiveSet({ set, number, onChange, onValidate, onRemove }: {
  set: SetEntry
  number: number
  onChange: (patch: Partial<SetEntry>) => void
  onValidate: () => void
  onRemove?: () => void
}) {
  return (
    <div className="active-set" role="group" aria-label={`Série ${number} en cours`}>
      <div className="set">
        <span>{number}</span>
        <NumberField label="Poids en kg" value={set.weight} onChange={(weight) => onChange({ weight })} />
        <NumberField label="Répétitions" integer value={set.reps} onChange={(reps) => onChange({ reps: reps || null })} />
        <NumberField label="RIR" integer max={MAX_RIR} value={set.rir} onChange={(rir) => onChange({ rir })} />
        <button className="primary" disabled={!set.reps} onClick={onValidate}>{set.done ? 'OK' : 'Valider'}</button>
      </div>
      <div className="steppers">
        <Stepper label="kg" onStep={(d) => onChange({ weight: stepWeight(set.weight, d) })} />
        <Stepper label="reps" onStep={(d) => onChange({ reps: stepReps(set.reps, d) })} />
        <Stepper label="RIR" onStep={(d) => onChange({ rir: stepRir(set.rir, d) })} />
      </div>
      {onRemove && <button className="text quiet" onClick={onRemove}>Retirer cette série</button>}
    </div>
  )
}

function EntryMenu({ entry, index, session, onClose }: {
  entry: SessionEntry
  index: number
  session: Session
  onClose: () => void
}) {
  const [replacing, setReplacing] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const inTemplate = useData().mesos
    .find((m) => m.id === session.mesoId)
    ?.templates.find((t) => t.id === session.templateId)
    ?.items.some((i) => i.exerciseId === entry.exerciseId)

  const move = (offset: number) => {
    const entries = session.entries.filter((e) => e.id !== entry.id)
    entries.splice(index + offset, 0, entry)
    upsert('sessions', { ...session, entries })
    onClose()
  }
  const replace = (exerciseId: string, forMeso: boolean) => {
    update((d) => ({
      sessions: d.sessions.map((s) => (s.id === session.id ? replaceExercise(s, entry.id, exerciseId, d.sessions) : s)),
      ...(forMeso && {
        mesos: updateTemplate(d, session, (items) =>
          items.some((i) => i.exerciseId === exerciseId)
            ? items.filter((i) => i.exerciseId !== entry.exerciseId)
            : items.map((i) => (i.exerciseId === entry.exerciseId ? { ...i, exerciseId } : i)),
        ),
      }),
    }))
    onClose()
  }

  if (picked)
    return (
      <Sheet title="Remplacer pour…" onClose={onClose}>
        <button className="secondary" onClick={() => replace(picked, false)}>Cette séance seulement</button>
        <button className="secondary" onClick={() => replace(picked, true)}>Toute la suite du mésocycle</button>
      </Sheet>
    )
  if (replacing)
    return (
      <ExercisePicker
        title="Remplacer par"
        exclude={[entry.exerciseId]}
        onClose={onClose}
        onPick={(id) => (session.status === 'active' && inTemplate ? setPicked(id) : replace(id, false))}
      />
    )
  return (
    <Sheet title="Options" onClose={onClose}>
      <button className="secondary" onClick={() => setReplacing(true)}>Remplacer l’exercice</button>
      {index > 0 && <button className="secondary" onClick={() => move(-1)}>Monter</button>}
      {index < session.entries.length - 1 && <button className="secondary" onClick={() => move(1)}>Descendre</button>}
      <button
        className="danger"
        onClick={() => {
          upsert('sessions', { ...session, entries: session.entries.filter((e) => e.id !== entry.id) })
          onClose()
        }}
      >
        Retirer de la séance
      </button>
    </Sheet>
  )
}

function FinishSheet({ session, onClose }: { session: Session; onClose: () => void }) {
  const data = useData()
  const template = data.mesos.find((m) => m.id === session.mesoId)?.templates.find((t) => t.id === session.templateId)
  const items = entriesAsItems(session)
  const changed = !!template && items.length > 0 && !sameItems(items, template.items)
  const [apply, setApply] = useState(false)
  const sets = session.entries.flatMap((e) => e.sets)
  const missing = sets.filter((s) => !s.done).length

  if (missing === sets.length)
    return (
      <Sheet title="Aucune série validée" onClose={onClose}>
        <p>Valide au moins une série pour terminer, ou abandonne la séance.</p>
      </Sheet>
    )
  return (
    <Sheet title="Terminer la séance ?" onClose={onClose}>
      {missing > 0 && <p>{missing === 1 ? 'Une série non validée sera ignorée.' : `${missing} séries non validées seront ignorées.`}</p>}
      {changed && (
        <label className="check">
          <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />
          <span>Garder ces exercices et ce nombre de séries pour la suite du mésocycle</span>
        </label>
      )}
      <button
        className="primary"
        onClick={() => {
          update((d) => {
            const sessions = d.sessions.map((s) => (s.id === session.id ? finishSession(s, Date.now()) : s))
            const mesos = apply ? updateTemplate(d, session, () => items) : d.mesos
            return { sessions, mesos: mesos.map((m) => (m.id === session.mesoId ? advanceRotation(m, sessions) : m)) }
          })
          replaceRoute(`resume/${session.id}`)
        }}
      >
        Terminer
      </button>
    </Sheet>
  )
}

export function SummaryScreen({ id }: { id: string }) {
  const data = useData()
  const session = data.sessions.find((s) => s.id === id)
  if (!session) return <Page title="Séance introuvable" back="">{null}</Page>
  const total = totals(session.entries.flatMap(doneSets))
  const records = newRecords(data.sessions, session)
  const minutes = Math.max(1, Math.round(((session.end ?? session.start) - session.start) / 60_000))
  return (
    <Page title="Séance terminée">
      <p className="muted">{session.name}</p>
      <dl className="figures">
        <div><dt>Durée</dt><dd>{minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`}</dd></div>
        <div><dt>Tonnage</dt><dd>{formatNumber(total.tonnage, 0)} kg</dd></div>
        <div><dt>Répétitions</dt><dd>{total.reps}</dd></div>
      </dl>
      <h2>{records.length ? plural(records.length, 'nouveau record').replace('nouveaus', 'nouveaux') : 'Pas de nouveau record'}</h2>
      <ul className="list">
        {records.map((r) => (
          <li key={r.exerciseId + r.text} className="row">
            <span>{exerciseName(data, r.exerciseId)}</span>
            <span className="muted">{r.text}</span>
          </li>
        ))}
      </ul>
      <button className="primary" onClick={() => go('')}>Retour à l’accueil</button>
    </Page>
  )
}
