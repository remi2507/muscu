/** Export et import des données. */
import { doneSets, finishedSessions, dayKey } from './logic'
import { emptyData, type Data } from './model'

const FORMAT = 'muscu-backup'
const VERSION = 1

export const toJson = (data: Data): string =>
  JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), data })

type Check = (value: unknown) => boolean
const isString: Check = (v) => typeof v === 'string'
const isNumber: Check = (v) => typeof v === 'number' && Number.isFinite(v)
const isBoolean: Check = (v) => typeof v === 'boolean'
const orNull = (check: Check): Check => (v) => v === null || check(v)
const listOf = (check: Check): Check => (v) => Array.isArray(v) && v.every(check)
const shape = (fields: Record<string, Check>): Check => (v) =>
  typeof v === 'object' &&
  v !== null &&
  Object.entries(fields).every(([key, check]) => check((v as Record<string, unknown>)[key]))

const isData = shape({
  exercises: listOf(shape({ id: isString, name: isString, group: isString, archived: isBoolean })),
  programs: listOf(
    shape({
      id: isString,
      name: isString,
      goal: isString,
      startDate: isString,
      endDate: isString,
      currentMesoId: orNull(isString),
      archived: isBoolean,
      createdAt: isNumber,
    }),
  ),
  mesos: listOf(
    shape({
      id: isString,
      programId: isString,
      name: isString,
      order: isNumber,
      plannedRotations: orNull(isNumber),
      rotation: isNumber,
      templates: listOf(
        shape({
          id: isString,
          name: isString,
          items: listOf(shape({ exerciseId: isString, sets: isNumber })),
        }),
      ),
    }),
  ),
  sessions: listOf(
    shape({
      id: isString,
      name: isString,
      status: (v) => v === 'active' || v === 'done' || v === 'skipped',
      start: isNumber,
      end: orNull(isNumber),
      programId: orNull(isString),
      mesoId: orNull(isString),
      templateId: orNull(isString),
      rotation: orNull(isNumber),
      note: isString,
      entries: listOf(
        shape({
          id: isString,
          exerciseId: isString,
          note: isString,
          sets: listOf(
            shape({
              id: isString,
              weight: orNull(isNumber),
              reps: orNull(isNumber),
              rir: orNull(isNumber),
              done: isBoolean,
            }),
          ),
        }),
      ),
    }),
  ),
  settings: shape({ activeProgramId: orNull(isString), lastExportAt: orNull(isNumber) }),
})

/** Lit une sauvegarde. Lève une erreur lisible si le fichier n'est pas valable. */
export function fromJson(text: string): Data {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error('Ce fichier n’est pas une sauvegarde lisible.')
  }
  const { format, version, data } = (file ?? {}) as Record<string, unknown>
  if (format !== FORMAT) throw new Error('Ce fichier n’est pas une sauvegarde de l’application.')
  if (version !== VERSION) throw new Error('Cette sauvegarde vient d’une autre version de l’application.')
  if (!isData(data)) throw new Error('Cette sauvegarde est incomplète ou abîmée.')
  return { ...emptyData(), ...(data as Data) }
}

/** CSV pour tableur français : point-virgule et virgule décimale. */
export function toCsv(data: Data): string {
  const names = new Map(data.exercises.map((e) => [e.id, e.name]))
  const mesos = new Map(data.mesos.map((m) => [m.id, m.name]))
  const programs = new Map(data.programs.map((p) => [p.id, p.name]))
  const cell = (value: string | number | null | undefined) => {
    if (typeof value === 'number') return String(value).replace('.', ',')
    // Une apostrophe évite qu'un tableur prenne le texte pour une formule.
    const text = (value ?? '').replace(/^(?=[=+\-@\t\r])/, "'")
    return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  }
  const rows: (string | number | null | undefined)[][] = [
    ['Date', 'Programme', 'Mésocycle', 'Rotation', 'Séance', 'Exercice', 'Série', 'Poids (kg)', 'Répétitions', 'RIR', 'Notes'],
  ]
  for (const s of finishedSessions(data.sessions))
    for (const entry of s.entries)
      doneSets(entry).forEach((set, i) =>
        rows.push([
          dayKey(s.start),
          programs.get(s.programId ?? ''),
          mesos.get(s.mesoId ?? ''),
          s.rotation,
          s.name,
          names.get(entry.exerciseId),
          i + 1,
          set.weight,
          set.reps,
          set.rir,
          entry.note,
        ]),
      )
  return '\uFEFF' + rows.map((row) => row.map(cell).join(';')).join('\r\n')
}

/** Ouvre la feuille de partage de l'iPhone, ou télécharge le fichier. false si annulé. */
export async function shareFile(name: string, type: string, content: string): Promise<boolean> {
  const file = new File([content], name, { type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false
      // Partage refusé : on tente le téléchargement.
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}
