/** Règles métier, sans interface ni stockage. */
import {
  MAX_RIR,
  newId,
  WEIGHT_STEP,
  type Data,
  type Meso,
  type Session,
  type SessionEntry,
  type SetEntry,
  type Template,
} from './model'

const round = (n: number) => Math.round(n * 1000) / 1000

// --- Saisie ---------------------------------------------------------------

/** Lit un nombre saisi à la française ("62,5"). null si vide, undefined si invalide. */
export function parseNumber(text: string): number | null | undefined {
  const clean = text.trim().replace(/\s/g, '').replace(',', '.')
  if (clean === '') return null
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(clean)) return undefined
  return round(Number(clean))
}

export const formatNumber = (n: number | null, digits = 3): string =>
  n === null ? '' : n.toLocaleString('fr-FR', { maximumFractionDigits: digits })

export function stepWeight(weight: number | null, direction: 1 | -1): number {
  return Math.max(0, round((weight ?? 0) + direction * WEIGHT_STEP))
}

export function stepReps(reps: number | null, direction: 1 | -1): number {
  return Math.max(1, (reps ?? 0) + direction)
}

/** En dessous de 0, le RIR redevient « non noté ». */
export function stepRir(rir: number | null, direction: 1 | -1): number | null {
  if (rir === null) return direction === 1 ? 0 : null
  const next = rir + direction
  return next < 0 ? null : Math.min(MAX_RIR, next)
}

// --- Séances passées --------------------------------------------------------

export const doneSets = (entry: SessionEntry): SetEntry[] => entry.sets.filter((s) => s.done)

/** Séances terminées, de la plus ancienne à la plus récente. */
export const finishedSessions = (sessions: Session[]): Session[] =>
  sessions.filter((s) => s.status === 'done').sort((a, b) => a.start - b.start)

/** Séries de la dernière séance terminée contenant l'exercice, avant `before`. */
export function lastPerformance(
  sessions: Session[],
  exerciseId: string,
  before = Infinity,
): SetEntry[] {
  const past = finishedSessions(sessions).filter((s) => s.start < before)
  for (const session of past.reverse()) {
    const sets = session.entries.filter((e) => e.exerciseId === exerciseId).flatMap(doneSets)
    if (sets.length) return sets
  }
  return []
}

export function lastNote(sessions: Session[], exerciseId: string, before = Infinity): string {
  const past = finishedSessions(sessions).filter((s) => s.start < before)
  for (const session of past.reverse()) {
    const entry = session.entries.find((e) => e.exerciseId === exerciseId && e.note.trim())
    if (entry) return entry.note.trim()
  }
  return ''
}

// --- Séance en cours --------------------------------------------------------

export function buildEntry(sessions: Session[], exerciseId: string, count: number): SessionEntry {
  const previous = lastPerformance(sessions, exerciseId)
  const sets = Array.from({ length: Math.max(1, count) }, (_, i): SetEntry => {
    const source = previous[i] ?? previous.at(-1)
    return {
      id: newId(),
      weight: source?.weight ?? null,
      reps: source?.reps ?? null,
      rir: source?.rir ?? null,
      done: false,
    }
  })
  return { id: newId(), exerciseId, note: '', sets }
}

export function buildSession(data: Data, template: Template | null, now: number): Session {
  const program = data.programs.find((p) => p.id === data.settings.activeProgramId)
  const meso = data.mesos.find((m) => m.id === program?.currentMesoId)
  return {
    id: newId(),
    name: template?.name ?? 'Séance libre',
    status: 'active',
    start: now,
    end: null,
    programId: meso ? meso.programId : null,
    mesoId: meso?.id ?? null,
    templateId: template?.id ?? null,
    rotation: meso?.rotation ?? null,
    note: '',
    entries: (template?.items ?? []).map((i) => buildEntry(data.sessions, i.exerciseId, i.sets)),
  }
}

/** Modifie une série. Un nouveau poids se reporte sur les séries suivantes non validées. */
export function updateSet(entry: SessionEntry, setId: string, patch: Partial<SetEntry>): SessionEntry {
  const index = entry.sets.findIndex((s) => s.id === setId)
  return {
    ...entry,
    sets: entry.sets.map((s, i) => {
      if (i === index) return { ...s, ...patch }
      if (i > index && !s.done && patch.weight !== undefined) return { ...s, weight: patch.weight }
      return s
    }),
  }
}

export function addSet(entry: SessionEntry): SessionEntry {
  const last = entry.sets.at(-1)
  const set: SetEntry = {
    id: newId(),
    weight: last?.weight ?? null,
    reps: last?.reps ?? null,
    rir: last?.rir ?? null,
    done: false,
  }
  return { ...entry, sets: [...entry.sets, set] }
}

/** Remplace un exercice. Les séries déjà validées restent sur l'ancien. */
export function replaceExercise(
  session: Session,
  entryId: string,
  exerciseId: string,
  sessions: Session[],
): Session {
  return {
    ...session,
    entries: session.entries.flatMap((entry) => {
      if (entry.id !== entryId) return [entry]
      const done = doneSets(entry)
      const next = buildEntry(sessions, exerciseId, entry.sets.length - done.length)
      return done.length ? [{ ...entry, sets: done }, next] : [next]
    }),
  }
}

/** Termine la séance : les séries non validées sont ignorées. */
export function finishSession(session: Session, now: number): Session {
  return {
    ...session,
    status: 'done',
    end: now,
    entries: session.entries
      .map((e) => ({ ...e, sets: doneSets(e) }))
      .filter((e) => e.sets.length > 0),
  }
}

/** Contenu d'une séance sous forme de modèle, pour l'appliquer au mésocycle. */
export function entriesAsItems(session: Session): Template['items'] {
  const items: Template['items'] = []
  for (const entry of session.entries) {
    const same = items.find((i) => i.exerciseId === entry.exerciseId)
    if (same) same.sets += entry.sets.length
    else items.push({ exerciseId: entry.exerciseId, sets: entry.sets.length })
  }
  return items
}

export const sameItems = (a: Template['items'], b: Template['items']): boolean =>
  a.length === b.length &&
  a.every((item, i) => item.exerciseId === b[i].exerciseId && item.sets === b[i].sets)

// --- Rotations ---------------------------------------------------------------

/** Séances types déjà faites ou passées dans la rotation en cours. */
export function closedTemplateIds(meso: Meso, sessions: Session[]): Set<string> {
  return new Set(
    sessions
      .filter((s) => s.mesoId === meso.id && s.rotation === meso.rotation && s.status !== 'active')
      .flatMap((s) => (s.templateId ? [s.templateId] : [])),
  )
}

export function nextTemplate(meso: Meso, sessions: Session[]): Template | null {
  const closed = closedTemplateIds(meso, sessions)
  return meso.templates.find((t) => !closed.has(t.id)) ?? meso.templates[0] ?? null
}

/** Passe à la rotation suivante quand toutes les séances sont faites ou passées. */
export function advanceRotation(meso: Meso, sessions: Session[]): Meso {
  if (!meso.templates.length) return meso
  const closed = closedTemplateIds(meso, sessions)
  return meso.templates.every((t) => closed.has(t.id))
    ? { ...meso, rotation: meso.rotation + 1 }
    : meso
}

// --- Mesures ------------------------------------------------------------------

export const setTonnage = (s: SetEntry): number => (s.weight ?? 0) * (s.reps ?? 0)

/** 1RM estimé (Epley), RIR ajouté aux répétitions. null au-delà de 12 répétitions. */
export function estimate1RM(s: SetEntry): number | null {
  if (!s.weight || !s.reps) return null
  const total = s.reps + (s.rir ?? 0)
  if (total > 12) return null
  return total === 1 ? s.weight : s.weight * (1 + total / 30)
}

export interface Totals {
  reps: number
  tonnage: number
  oneRM: number | null
  maxWeight: number | null
  sets: number
}

export function totals(sets: SetEntry[]): Totals {
  const oneRMs = sets.map(estimate1RM).filter((n) => n !== null)
  const weights = sets.map((s) => s.weight).filter((n) => n !== null)
  return {
    reps: sets.reduce((sum, s) => sum + (s.reps ?? 0), 0),
    tonnage: round(sets.reduce((sum, s) => sum + setTonnage(s), 0)),
    oneRM: oneRMs.length ? Math.max(...oneRMs) : null,
    maxWeight: weights.length ? Math.max(...weights) : null,
    sets: sets.length,
  }
}

export type Scope =
  | { kind: 'exercise'; id: string }
  | { kind: 'template'; id: string }
  | { kind: 'group'; name: string }

export interface RotationPoint extends Totals {
  key: string
  mesoId: string | null
  mesoName: string
  /** Numéro de rotation, ou null pour une séance hors programme. */
  rotation: number | null
  start: number
  /** Rotation encore en cours : le total peut encore monter. */
  open: boolean
}

/** Un point par rotation, dans l'ordre. Une séance hors programme forme son propre point. */
export function rotationPoints(data: Data, scope: Scope): RotationPoint[] {
  const groups = new Map(data.exercises.map((e) => [e.id, e.group]))
  const buckets = new Map<string, { session: Session; sets: SetEntry[] }>()
  for (const session of finishedSessions(data.sessions)) {
    if (scope.kind === 'template' && session.templateId !== scope.id) continue
    const sets = session.entries
      .filter((e) => {
        if (scope.kind === 'exercise') return e.exerciseId === scope.id
        if (scope.kind === 'group') return groups.get(e.exerciseId) === scope.name
        return true
      })
      .flatMap(doneSets)
    if (!sets.length) continue
    const key = session.mesoId ? `${session.mesoId}/${session.rotation}` : session.id
    const bucket = buckets.get(key)
    if (bucket) bucket.sets.push(...sets)
    else buckets.set(key, { session, sets })
  }
  return [...buckets].map(([key, { session, sets }]) => {
    const meso = data.mesos.find((m) => m.id === session.mesoId)
    const program = data.programs.find((p) => p.id === meso?.programId)
    return {
      key,
      mesoId: session.mesoId,
      mesoName: meso?.name ?? 'Hors programme',
      rotation: session.rotation,
      start: session.start,
      open:
        !!meso &&
        meso.rotation === session.rotation &&
        program?.currentMesoId === meso.id &&
        data.settings.activeProgramId === program.id,
      ...totals(sets),
    }
  })
}

// --- Records -------------------------------------------------------------------

export interface Records {
  weight: number | null
  oneRM: number | null
  /** Répétitions maximales pour chaque poids ; clé 0 pour les séries sans poids. */
  repsAt: Map<number, number>
}

export function computeRecords(sessions: Session[], exerciseId: string): Records {
  const records: Records = { weight: null, oneRM: null, repsAt: new Map() }
  for (const session of finishedSessions(sessions)) {
    for (const entry of session.entries) {
      if (entry.exerciseId !== exerciseId) continue
      for (const s of doneSets(entry)) {
        const weight = s.weight ?? 0
        if (weight > (records.weight ?? 0)) records.weight = weight
        const oneRM = estimate1RM(s)
        if (oneRM !== null && oneRM > (records.oneRM ?? 0)) records.oneRM = oneRM
        records.repsAt.set(weight, Math.max(records.repsAt.get(weight) ?? 0, s.reps ?? 0))
      }
    }
  }
  return records
}

export interface NewRecord {
  exerciseId: string
  text: string
}

/** Records battus par une séance. La première séance d'un exercice sert de référence. */
export function newRecords(sessions: Session[], session: Session): NewRecord[] {
  const before = sessions.filter((s) => s.id !== session.id && s.start < session.start)
  const result: NewRecord[] = []
  for (const exerciseId of new Set(session.entries.map((e) => e.exerciseId))) {
    const old = computeRecords(before, exerciseId)
    if (!old.repsAt.size) continue
    const now = computeRecords([session], exerciseId)
    if (now.weight !== null && now.weight > (old.weight ?? 0))
      result.push({ exerciseId, text: `Poids le plus lourd : ${formatNumber(now.weight)} kg` })
    if (now.oneRM !== null && old.oneRM !== null && now.oneRM > old.oneRM + 1e-9)
      result.push({ exerciseId, text: `1RM estimé : ${formatNumber(now.oneRM, 1)} kg` })
    for (const [weight, reps] of now.repsAt) {
      const previous = old.repsAt.get(weight)
      if (previous !== undefined && reps > previous)
        result.push({
          exerciseId,
          text: weight
            ? `${reps} répétitions à ${formatNumber(weight)} kg`
            : `${reps} répétitions sans poids`,
        })
    }
  }
  return result
}

// --- Régularité -------------------------------------------------------------------

/** Clé locale AAAA-MM-JJ. */
export function dayKey(time: number | Date): string {
  const d = new Date(time)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Semaines (lundi à dimanche) couvrant le mois. */
export function monthWeeks(year: number, month: number): Date[][] {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const weeks: Date[][] = []
  for (let start = 1 - offset; ; start += 7) {
    const week = Array.from({ length: 7 }, (_, i) => new Date(year, month, start + i))
    if (week[0].getMonth() !== first.getMonth() && start > 1) break
    weeks.push(week)
  }
  return weeks
}

const EXPORT_REMINDER = 30 * 24 * 3600 * 1000

export function needsExport(data: Data, now: number): boolean {
  const first = finishedSessions(data.sessions)[0]
  if (!first) return false
  return now - (data.settings.lastExportAt ?? first.start) > EXPORT_REMINDER
}
