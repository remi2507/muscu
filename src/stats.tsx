/** Progression par rotation, records et régularité. */
import { useEffect, useRef, useState } from 'react'
import {
  computeRecords, dayKey, finishedSessions, formatNumber, monthWeeks, rotationPoints,
  type RotationPoint, type Scope,
} from './logic'
import { useData } from './store'
import { byName, formatDate, Page, plural, Segments } from './ui'

type Measure = 'reps' | 'tonnage' | 'oneRM'
const MEASURES: [Measure, string][] = [['reps', 'Répétitions'], ['tonnage', 'Tonnage'], ['oneRM', '1RM estimé']]
const format = (n: number, measure: Measure) =>
  measure === 'reps' ? plural(n, 'rep') : `${formatNumber(n, measure === 'tonnage' ? 0 : 1)} kg`

const pointName = (p: RotationPoint) =>
  p.rotation === null ? formatDate(p.start) : `${p.mesoName}, rotation ${p.rotation}`

export function StatsScreen() {
  const data = useData()
  const [scopeKey, setScopeKey] = useState<string | null>(null)
  const [cycle, setCycle] = useState('all')
  const [measure, setMeasure] = useState<Measure>('reps')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const sessions = finishedSessions(data.sessions)
  const usedIds = new Set(sessions.flatMap((s) => s.entries.map((e) => e.exerciseId)))
  const exercises = data.exercises.filter((e) => usedIds.has(e.id)).sort(byName)
  const templates = data.mesos.flatMap((m) =>
    m.templates.filter((t) => sessions.some((s) => s.templateId === t.id)).map((t) => ({ id: t.id, name: `${t.name} (${m.name})` })),
  )
  const groups = [...new Set(exercises.map((e) => e.group).filter(Boolean))].sort()

  if (!sessions.length)
    return (
      <Page title="Statistiques">
        <p>Tes courbes apparaîtront après ta première séance terminée.</p>
      </Page>
    )

  const key = scopeKey ?? `exercise:${sessions.at(-1)!.entries[0]?.exerciseId}`
  const value = key.slice(key.indexOf(':') + 1)
  const scope: Scope = key.startsWith('group:')
    ? { kind: 'group', name: value }
    : { kind: key.startsWith('template:') ? 'template' : 'exercise', id: value }
  const mesoIds = new Set(
    data.mesos.filter((m) => cycle === 'all' || cycle === m.id || cycle === m.programId).map((m) => m.id),
  )
  const points = rotationPoints(data, scope).filter((p) => cycle === 'all' || (p.mesoId && mesoIds.has(p.mesoId)))
  const plotted = points.filter((p) => p[measure] !== null)
  const selected = plotted.find((p) => p.key === selectedKey) ?? plotted.at(-1)

  return (
    <Page title="Statistiques">
      <label className="field">
        <span>Afficher</span>
        <select value={key} onChange={(e) => { setScopeKey(e.target.value); setSelectedKey(null) }}>
          <optgroup label="Exercices">{exercises.map((e) => <option key={e.id} value={`exercise:${e.id}`}>{e.name}</option>)}</optgroup>
          {templates.length > 0 && <optgroup label="Séances">{templates.map((t) => <option key={t.id} value={`template:${t.id}`}>{t.name}</option>)}</optgroup>}
          {groups.length > 0 && <optgroup label="Groupes musculaires">{groups.map((g) => <option key={g} value={`group:${g}`}>{g}</option>)}</optgroup>}
        </select>
      </label>
      {data.mesos.length > 0 && (
        <label className="field">
          <span>Cycles</span>
          <select value={cycle} onChange={(e) => setCycle(e.target.value)}>
            <option value="all">Tous</option>
            {data.programs.map((p) => (
              <optgroup key={p.id} label={p.name}>
                <option value={p.id}>Tout le programme</option>
                {data.mesos.filter((m) => m.programId === p.id).sort((a, b) => a.order - b.order).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <Segments label="Mesure" options={MEASURES} value={measure} onChange={setMeasure} />
      {selected ? (
        <>
          <PointDetails point={selected} points={plotted} measure={measure} />
          <Chart points={plotted} measure={measure} selected={selected.key} onSelect={setSelectedKey} />
        </>
      ) : (
        <p className="muted">
          {measure === 'oneRM' && points.length
            ? 'Le 1RM estimé demande un poids et 12 répétitions au plus, RIR compris.'
            : 'Aucune séance sur cette sélection.'}
        </p>
      )}
      {scope.kind === 'exercise' && <RecordList exerciseId={scope.id} />}
      {points.length > 0 && <RotationTable points={points} />}
      <Calendar />
    </Page>
  )
}

function PointDetails({ point, points, measure }: { point: RotationPoint; points: RotationPoint[]; measure: Measure }) {
  const value = point[measure] ?? 0
  const previous = points[points.indexOf(point) - 1]
  const first = points.find((p) => p.mesoId === point.mesoId)
  const gap = (from: RotationPoint) => {
    const base = from[measure] ?? 0
    const diff = value - base
    const sign = diff > 0 ? '+' : diff < 0 ? '−' : ''
    const percent = base ? ` (${sign}${formatNumber(Math.abs(diff / base) * 100, 1)} %)` : ''
    return diff ? `${sign}${format(Math.abs(diff), measure)}${percent}` : 'Identique'
  }
  return (
    <section className="details" aria-live="polite">
      <p className="muted">{pointName(point)}{point.open && ' · en cours, total provisoire'}</p>
      <p className="hero">{format(value, measure)}</p>
      <p className="muted">
        {plural(point.sets, 'série')}{point.maxWeight ? ` · charge max ${formatNumber(point.maxWeight)} kg` : ''}
      </p>
      {previous && <p className="line"><span>Depuis la précédente</span><span>{gap(previous)}</span></p>}
      {point.mesoId && first && first !== point && first !== previous && (
        <p className="line"><span>Depuis le début du mésocycle</span><span>{gap(first)}</span></p>
      )}
    </section>
  )
}

/** Pas « rond » pour environ trois lignes de repère. */
function niceStep(range: number): number {
  const raw = range / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  return ([1, 2, 2.5, 5, 10].find((n) => n * power >= raw) ?? 10) * power
}

const HEIGHT = 200
const TOP = 28
const BOTTOM = 24
const LEFT = 8
const RIGHT = 44
const GAP = 48

function Chart({ points, measure, selected, onSelect }: {
  points: RotationPoint[]
  measure: Measure
  selected: string
  onSelect: (key: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(340)
  useEffect(() => {
    const element = box.current!
    const observer = new ResizeObserver(() => setAvailable(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    box.current!.scrollLeft = box.current!.scrollWidth
  }, [points.length, available])

  const values = points.map((p) => p[measure] ?? 0)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const step = niceStep(high - low || Math.max(high * 0.2, 1))
  const from = Math.max(0, Math.floor(low / step - 0.25) * step)
  const to = Math.ceil(high / step + 0.25) * step
  const ticks = Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step)
  const width = Math.max(available, LEFT + RIGHT + points.length * GAP)
  const slot = Math.min(96, (width - LEFT - RIGHT) / points.length)
  const x = (i: number) => LEFT + slot * (i + 0.5)
  const y = (v: number) => HEIGHT - BOTTOM - ((v - from) / (to - from)) * (HEIGHT - TOP - BOTTOM)

  return (
    <div className="chart" ref={box}>
      <svg width={width} height={HEIGHT} role="group" aria-label="Évolution par rotation">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} className="grid" />
            <text x={width - RIGHT + 6} y={y(t) + 4}>{formatNumber(t, 1)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          if (p.mesoId === points[i - 1]?.mesoId) return null
          const next = points.findIndex((q, n) => n > i && q.mesoId !== p.mesoId)
          const room = Math.floor((((next < 0 ? points.length : next) - i) * slot) / 6.5)
          return (
            <g key={p.key}>
              {i > 0 && <line x1={x(i) - slot / 2} x2={x(i) - slot / 2} y1={8} y2={HEIGHT - BOTTOM} className="divider" />}
              <text x={x(i) - slot / 2 + 4} y={14}>{p.mesoName.length > room ? `${p.mesoName.slice(0, room - 1)}…` : p.mesoName}</text>
            </g>
          )
        })}
        <polyline points={points.map((_, i) => `${x(i)},${y(values[i])}`).join(' ')} className="curve" />
        {points.map((p, i) => (
          <g
            key={p.key}
            role="button"
            tabIndex={0}
            aria-pressed={p.key === selected}
            aria-label={`${pointName(p)} : ${format(values[i], measure)}`}
            onClick={() => onSelect(p.key)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(p.key))}
          >
            <rect x={x(i) - slot / 2} y={0} width={slot} height={HEIGHT} fill="transparent" />
            {p.key === selected && <circle cx={x(i)} cy={y(values[i])} r={10} className="halo" />}
            <circle cx={x(i)} cy={y(values[i])} r={4.5} className={p.open ? 'dot open' : 'dot'} />
            <text x={x(i)} y={HEIGHT - 6} textAnchor="middle" className={p.key === selected ? 'strong' : ''}>
              {p.rotation === null ? new Date(p.start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' }) : `R${p.rotation}`}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

function RecordList({ exerciseId }: { exerciseId: string }) {
  const data = useData()
  const records = computeRecords(data.sessions, exerciseId)
  const reps = [...records.repsAt].sort((a, b) => b[0] - a[0])
  return (
    <section>
      <h2>Records</h2>
      <ul className="list">
        {records.weight !== null && <li className="row"><span>Poids le plus lourd</span><span>{formatNumber(records.weight)} kg</span></li>}
        {records.oneRM !== null && <li className="row"><span>1RM estimé</span><span>{formatNumber(records.oneRM, 1)} kg</span></li>}
      </ul>
      <details>
        <summary>Répétitions maximales par poids</summary>
        <ul className="list">
          {reps.map(([weight, count]) => (
            <li key={weight} className="row"><span>{weight ? `${formatNumber(weight)} kg` : 'Sans poids'}</span><span>{plural(count, 'rep')}</span></li>
          ))}
        </ul>
      </details>
    </section>
  )
}

function RotationTable({ points }: { points: RotationPoint[] }) {
  return (
    <details>
      <summary>Détail par rotation</summary>
      <div className="scroll">
        <table>
          <thead><tr><th>Rotation</th><th>Séries</th><th>Reps</th><th>Tonnage</th><th>Max</th><th>1RM</th></tr></thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.key}>
                <th scope="row">{p.rotation === null ? formatDate(p.start, { month: 'short' }) : `R${p.rotation}`}<small>{p.mesoName}</small></th>
                <td>{p.sets}</td>
                <td>{p.reps}</td>
                <td>{formatNumber(p.tonnage, 0)}</td>
                <td>{formatNumber(p.maxWeight) || '–'}</td>
                <td>{formatNumber(p.oneRM, 1) || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

function Calendar() {
  const { sessions } = useData()
  const [offset, setOffset] = useState(0)
  const now = new Date()
  const month = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const counts = new Map<string, number>()
  for (const s of finishedSessions(sessions)) counts.set(dayKey(s.start), (counts.get(dayKey(s.start)) ?? 0) + 1)
  const count = (days: Date[]) => days.reduce((sum, d) => sum + (counts.get(dayKey(d)) ?? 0), 0)
  const weeks = monthWeeks(month.getFullYear(), month.getMonth())
  const inMonth = (d: Date) => d.getMonth() === month.getMonth()
  const title = month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  return (
    <section>
      <h2>Régularité</h2>
      <div className="line">
        <button className="text" aria-label="Mois précédent" onClick={() => setOffset(offset - 1)}>‹</button>
        <span>{title} · {plural(count(weeks.flat().filter(inMonth)), 'séance')}</span>
        <button className="text" aria-label="Mois suivant" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}>›</button>
      </div>
      <table className="calendar">
        <thead><tr>{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <th key={i}>{d}</th>)}<th>Total</th></tr></thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={dayKey(week[0])}>
              {week.map((d) => {
                const trained = counts.has(dayKey(d))
                return (
                  <td key={dayKey(d)} className={inMonth(d) ? '' : 'outside'}>
                    <span className={trained ? 'trained' : ''} aria-label={trained ? `${formatDate(d.getTime())}, entraînement` : undefined}>{d.getDate()}</span>
                  </td>
                )
              })}
              <td className="muted">{count(week)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
