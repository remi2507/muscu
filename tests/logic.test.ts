import { describe, expect, it } from 'vitest'
import { fromJson, toCsv, toJson } from '../src/backup'
import * as L from '../src/logic'
import { emptyData, type Data, type Session, type SetEntry } from '../src/model'

let n = 0
const set = (weight: number | null, reps: number, rir: number | null = null, done = true): SetEntry => ({
  id: `s${n++}`, weight, reps, rir, done,
})
const session = (start: number, sets: SetEntry[], over: Partial<Session> = {}): Session => ({
  id: `x${n++}`, name: 'Push', status: 'done', start, end: start + 1, programId: 'p', mesoId: 'm',
  templateId: 't1', rotation: 1, note: '', entries: [{ id: `e${n++}`, exerciseId: 'bench', note: '', sets }], ...over,
})
const data = (sessions: Session[], rotation = 1): Data => ({
  ...emptyData(),
  exercises: [{ id: 'bench', name: 'Développé couché', group: 'Pecs', archived: false }],
  programs: [{ id: 'p', name: 'PPL', goal: '', startDate: '', endDate: '', currentMesoId: 'm', archived: false, createdAt: 0 }],
  mesos: [{
    id: 'm', programId: 'p', name: 'Bloc 1', order: 0, plannedRotations: null, rotation,
    templates: ['Push', 'Pull', 'Legs'].map((name, i) => ({ id: `t${i + 1}`, name, items: [{ exerciseId: 'bench', sets: 3 }] })),
  }],
  sessions,
  settings: { activeProgramId: 'p', lastExportAt: null },
})

describe('saisie', () => {
  it('lit les nombres à la française', () => {
    expect(L.parseNumber('61,25')).toBe(61.25)
    expect(L.parseNumber('61.25')).toBe(61.25)
    expect(L.parseNumber('')).toBeNull()
    expect(L.parseNumber('abc')).toBeUndefined()
    expect(L.parseNumber('-5')).toBeUndefined()
  })
  it('avance de 1,25 kg depuis n’importe quel poids', () => {
    expect(L.stepWeight(60, 1)).toBe(61.25)
    expect(L.stepWeight(61.3, -1)).toBe(60.05)
    expect(L.stepWeight(0.5, -1)).toBe(0)
  })
  it('borne le RIR et permet de l’effacer', () => {
    expect(L.stepRir(null, 1)).toBe(0)
    expect(L.stepRir(0, -1)).toBeNull()
    expect(L.stepRir(5, 1)).toBe(5)
  })
  it('préremplit chaque série avec la même série de la dernière fois', () => {
    const d = data([session(1, [set(50, 12)]), session(2, [set(60, 10, 2), set(60, 8, 1)], { templateId: 't2' })])
    const entry = L.buildSession(d, d.mesos[0].templates[0], 3).entries[0]
    expect(entry.sets.map((s) => [s.weight, s.reps, s.rir, s.done])).toEqual([
      [60, 10, 2, false], [60, 8, 1, false], [60, 8, 1, false],
    ])
  })
  it('reporte un poids modifié sur les séries suivantes non validées', () => {
    const entry = { id: 'e', exerciseId: 'bench', note: '', sets: [set(60, 10, null, false), set(60, 10), set(60, 8, null, false)] }
    expect(L.updateSet(entry, entry.sets[0].id, { weight: 62.5 }).sets.map((s) => s.weight)).toEqual([62.5, 60, 62.5])
    expect(L.updateSet(entry, entry.sets[0].id, { reps: 9 }).sets.map((s) => s.reps)).toEqual([9, 10, 8])
  })
  it('garde les séries validées sur l’ancien exercice', () => {
    const s = session(1, [set(60, 10), set(60, 10, null, false)], { status: 'active' })
    const next = L.replaceExercise(s, s.entries[0].id, 'dips', [])
    expect(next.entries.map((e) => [e.exerciseId, e.sets.length])).toEqual([['bench', 1], ['dips', 1]])
  })
  it('ignore les séries non validées à la fin', () => {
    const s = session(1, [set(60, 10), set(60, 10, null, false)], { status: 'active' })
    expect(L.finishSession(s, 9).entries[0].sets).toHaveLength(1)
  })
})

describe('rotations', () => {
  it('avance quand toutes les séances sont faites ou passées', () => {
    const two = [session(1, [set(1, 1)]), session(2, [], { templateId: 't2', status: 'skipped' })]
    const d = data(two)
    expect(L.nextTemplate(d.mesos[0], two)?.name).toBe('Legs')
    expect(L.advanceRotation(d.mesos[0], two).rotation).toBe(1)
    const three = [...two, session(3, [set(1, 1)], { templateId: 't3' })]
    const meso = L.advanceRotation(d.mesos[0], three)
    expect(meso.rotation).toBe(2)
    expect(L.nextTemplate(meso, three)?.name).toBe('Push')
  })
})

describe('statistiques', () => {
  it('estime le 1RM avec le RIR', () => {
    expect(L.estimate1RM(set(60, 8, 2))).toBeCloseTo(80)
    expect(L.estimate1RM(set(100, 1, 0))).toBe(100)
    expect(L.estimate1RM(set(100, 1))).toBe(100)
    expect(L.estimate1RM(set(60, 12, 1))).toBeNull()
    expect(L.estimate1RM(set(null, 8))).toBeNull()
  })
  it('regroupe par rotation, pas par date', () => {
    const d = data([session(1, [set(60, 10)]), session(9e9, [set(60, 5)], { templateId: 't2' }), session(1e10, [set(62.5, 10)], { rotation: 2 })], 2)
    const points = L.rotationPoints(d, { kind: 'exercise', id: 'bench' })
    expect(points.map((p) => [p.rotation, p.reps, p.tonnage, p.sets, p.open])).toEqual([[1, 15, 900, 2, false], [2, 10, 625, 1, true]])
    expect(L.rotationPoints(d, { kind: 'group', name: 'Pecs' })).toHaveLength(2)
    expect(L.rotationPoints(d, { kind: 'template', id: 't2' })).toHaveLength(1)
  })
  it('détecte les records et les recalcule après suppression', () => {
    const first = session(1, [set(60, 10)])
    const second = session(2, [set(60, 11), set(65, 5)])
    expect(L.newRecords([first], first)).toEqual([])
    expect(L.newRecords([first, second], second).map((r) => r.text)).toEqual([
      'Poids le plus lourd : 65 kg', '1RM estimé : 82 kg', '11 répétitions à 60 kg',
    ])
    expect(L.computeRecords([first, second], 'bench').weight).toBe(65)
    expect(L.computeRecords([first], 'bench').weight).toBe(60)
  })
  it('construit des semaines du lundi au dimanche', () => {
    for (let m = 0; m < 24; m++) {
      const days = L.monthWeeks(2026, m).flat()
      expect(days[0].getDay()).toBe(1)
      const inMonth = days.filter((d) => d.getMonth() === m % 12)
      expect(inMonth).toHaveLength(new Date(2026, m + 1, 0).getDate())
    }
  })
})

describe('sauvegarde', () => {
  it('redonne les mêmes données', () => {
    const d = data([session(1, [set(61.25, 10, 1)])])
    expect(fromJson(toJson(d))).toEqual(d)
  })
  it('refuse un fichier étranger ou abîmé', () => {
    expect(() => fromJson('coucou')).toThrow(/lisible/)
    expect(() => fromJson('null')).toThrow(/application/)
    const file = JSON.parse(toJson(data([session(1, [set(60, 10)])])))
    file.data.sessions[0].entries[0].sets[0].reps = 'dix'
    expect(() => fromJson(JSON.stringify(file))).toThrow(/abîmée/)
  })
  it('écrit un CSV lisible par un tableur français', () => {
    const d = data([session(1, [set(61.25, 10, 1)])])
    d.exercises[0].name = '=Couché; "large"'
    expect(toCsv(d)).toContain(`"'=Couché; ""large""";1;61,25;10;1`)
  })
  it('propose un export après 30 jours', () => {
    const day = 864e5
    const d = data([session(1, [set(60, 10)])])
    expect(L.needsExport(d, 29 * day)).toBe(false)
    expect(L.needsExport(d, 31 * day)).toBe(true)
    expect(L.needsExport(emptyData(), 99 * day)).toBe(false)
  })
})
