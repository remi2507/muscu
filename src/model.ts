/** Modèle de données. Une séance contient ses exercices et ses séries. */

export interface Exercise {
  id: string
  name: string
  group: string
  archived: boolean
}

export interface TemplateItem {
  exerciseId: string
  sets: number
}

/** Séance type : une étape de la rotation d'un mésocycle. */
export interface Template {
  id: string
  name: string
  items: TemplateItem[]
}

export interface Meso {
  id: string
  programId: string
  name: string
  order: number
  /** Nombre de rotations prévu, à titre de repère. */
  plannedRotations: number | null
  /** Numéro de la rotation (microcycle) en cours. */
  rotation: number
  templates: Template[]
}

export interface Program {
  id: string
  name: string
  goal: string
  startDate: string
  endDate: string
  currentMesoId: string | null
  archived: boolean
  createdAt: number
}

export interface SetEntry {
  id: string
  weight: number | null
  reps: number | null
  rir: number | null
  done: boolean
}

export interface SessionEntry {
  id: string
  exerciseId: string
  note: string
  sets: SetEntry[]
}

export type SessionStatus = 'active' | 'done' | 'skipped'

export interface Session {
  id: string
  name: string
  status: SessionStatus
  start: number
  end: number | null
  programId: string | null
  mesoId: string | null
  templateId: string | null
  rotation: number | null
  note: string
  entries: SessionEntry[]
}

export interface Settings {
  activeProgramId: string | null
  lastExportAt: number | null
}

export interface Data {
  exercises: Exercise[]
  programs: Program[]
  mesos: Meso[]
  sessions: Session[]
  settings: Settings
}

export const emptyData = (): Data => ({
  exercises: [],
  programs: [],
  mesos: [],
  sessions: [],
  settings: { activeProgramId: null, lastExportAt: null },
})

export const newId = (): string => crypto.randomUUID()

export const WEIGHT_STEP = 1.25
export const MAX_RIR = 5
