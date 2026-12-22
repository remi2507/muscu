import { useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { fromJson, shareFile, toCsv, toJson } from './backup'
import {
  advanceRotation, buildSession, closedTemplateIds, dayKey, doneSets, finishedSessions, formatNumber,
  needsExport, nextTemplate, totals,
} from './logic'
import { emptyData, type Data, type Template } from './model'
import { ExercisesScreen, MesoScreen, ProgramScreen, ProgramsScreen } from './programs'
import { SessionScreen, SummaryScreen } from './session'
import { StatsScreen } from './stats'
import { getData, remove, replaceAll, update, useData, useSaveError } from './store'
import { Confirm, exerciseName, formatDate, go, Page, plural, useRoute } from './ui'

const TABS = [['', 'Séance'], ['programmes', 'Programmes'], ['historique', 'Historique'], ['stats', 'Stats']]
const TAB_OF: Record<string, string> = { programme: 'programmes', meso: 'programmes', exercices: 'programmes', reglages: '', resume: '', seance: '' }

export function App() {
  const [screen, id = ''] = useRoute()
  const saveError = useSaveError()
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()
  const tab = TAB_OF[screen] ?? screen
  return (
    <>
      {saveError && <p className="banner" role="alert">L’enregistrement a échoué. Exporte tes données dans les réglages, puis relance l’application.</p>}
      {needRefresh && screen !== 'seance' && (
        <p className="banner">Nouvelle version prête. <button className="text" onClick={() => void updateServiceWorker(true)}>Mettre à jour</button></p>
      )}
      <Screen key={`${screen}/${id}`} screen={screen} id={id} />
      <nav aria-label="Navigation">
        {TABS.map(([path, label]) => (
          <a key={path} href={`#/${path}`} aria-current={tab === path ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
    </>
  )
}

function Screen({ screen, id }: { screen: string; id: string }) {
  switch (screen) {
    case 'seance': return <SessionScreen id={id} />
    case 'resume': return <SummaryScreen id={id} />
    case 'programmes': return <ProgramsScreen />
    case 'programme': return <ProgramScreen id={id} />
    case 'meso': return <MesoScreen id={id} />
    case 'exercices': return <ExercisesScreen />
    case 'historique': return <HistoryScreen />
    case 'stats': return <StatsScreen />
    case 'reglages': return <SettingsScreen />
    default: return <HomeScreen />
  }
}

function start(template: Template | null) {
  const session = buildSession(getData(), template, Date.now())
  update((d) => ({ sessions: [...d.sessions, session] }))
  go(`seance/${session.id}`)
}

function skip(template: Template) {
  update((d) => {
    const now = Date.now()
    const skipped = { ...buildSession(d, template, now), status: 'skipped' as const, end: now, entries: [] }
    const sessions = [...d.sessions, skipped]
    return { sessions, mesos: d.mesos.map((m) => (m.id === skipped.mesoId ? advanceRotation(m, sessions) : m)) }
  })
}

function HomeScreen() {
  const data = useData()
  const program = data.programs.find((p) => p.id === data.settings.activeProgramId)
  const meso = data.mesos.find((m) => m.id === program?.currentMesoId)
  const active = data.sessions.find((s) => s.status === 'active')
  const next = meso && nextTemplate(meso, data.sessions)
  const closed = meso ? closedTemplateIds(meso, data.sessions) : new Set<string>()
  const lastDate = (t: Template) => finishedSessions(data.sessions).findLast((s) => s.templateId === t.id)?.start

  return (
    <Page title={active ? 'Séance en cours' : next ? next.name : 'Séance'} action={<a className="text" href="#/reglages">Réglages</a>}>
      {program && meso && (
        <p className="muted">
          {program.name} · {meso.name} · Rotation {meso.rotation}{meso.plannedRotations ? ` / ${meso.plannedRotations}` : ''}
        </p>
      )}
      {needsExport(data, Date.now()) && (
        <p className="banner">Ta dernière sauvegarde date de plus de 30 jours. <a href="#/reglages">Exporter</a></p>
      )}
      {active ? (
        <>
          <p>{active.name}, commencée le {formatDate(active.start)}.</p>
          <button className="primary" onClick={() => go(`seance/${active.id}`)}>Reprendre la séance</button>
        </>
      ) : (
        <>
          {next && meso ? (
            <>
              <ul className="list">
                {next.items.map((i) => (
                  <li key={i.exerciseId} className="row"><span>{exerciseName(data, i.exerciseId)}</span><span className="muted">{plural(i.sets, 'série')}</span></li>
                ))}
              </ul>
              {!next.items.length && <p>Cette séance est vide. <a href={`#/meso/${meso.id}`}>Ajoute ses exercices</a>, ou démarre et ajoute-les au fur et à mesure.</p>}
              <button className="primary" onClick={() => start(next)}>Démarrer {next.name}</button>
              <button className="text quiet" onClick={() => skip(next)}>Passer cette séance</button>
              <h2>Rotation {meso.rotation}</h2>
              <ul className="list">
                {meso.templates.map((t) => {
                  const date = lastDate(t)
                  return (
                    <li key={t.id}>
                      <button className="row" aria-label={`Démarrer ${t.name}`} onClick={() => start(t)}>
                        <span>{t.name}</span>
                        <span className="muted">{closed.has(t.id) ? 'Terminée · ' : ''}{date ? formatDate(date, { month: 'short' }) : 'Jamais faite'}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          ) : meso ? (
            <><p>Ajoute les séances de ta rotation, par exemple Push, Pull, Legs.</p><a className="primary" href={`#/meso/${meso.id}`}>Remplir {meso.name}</a></>
          ) : (
            <><p>Crée un programme pour organiser tes cycles, ou lance une séance libre.</p><a className="primary" href="#/programmes">{data.programs.length ? 'Choisir un programme' : 'Créer un programme'}</a></>
          )}
          <button className="secondary" onClick={() => start(null)}>Séance libre</button>
        </>
      )}
    </Page>
  )
}

function HistoryScreen() {
  const data = useData()
  const past = data.sessions.filter((s) => s.status !== 'active').sort((a, b) => b.start - a.start)
  const months = Map.groupBy(past, (s) => formatDate(s.start, { day: undefined, year: 'numeric' }))
  return (
    <Page title="Historique">
      {!past.length && <p>Tes séances terminées apparaîtront ici.</p>}
      {[...months].map(([month, sessions]) => (
        <section key={month}>
          <h2>{month}</h2>
          <ul className="list">
            {sessions.map((s) => {
              const label = <span>{s.name}<small>{formatDate(s.start, { weekday: 'short', month: 'short' })}{s.rotation !== null && ` · rotation ${s.rotation}`}</small></span>
              const total = totals(s.entries.flatMap(doneSets))
              return (
                <li key={s.id}>
                  {s.status === 'skipped' ? (
                    <div className="row muted">{label}<button className="text" aria-label={`Effacer ${s.name}, séance passée`} onClick={() => remove('sessions', s.id)}>Passée ×</button></div>
                  ) : (
                    <a className="row" href={`#/seance/${s.id}`}>{label}<span className="muted">{plural(total.sets, 'série')} · {total.tonnage ? `${formatNumber(total.tonnage, 0)} kg` : plural(total.reps, 'rep')}</span></a>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </Page>
  )
}

function SettingsScreen() {
  const data = useData()
  const [pending, setPending] = useState<Data | null>(null)
  const [erasing, setErasing] = useState(false)
  const [message, setMessage] = useState('')
  const stamp = dayKey(Date.now())

  const exportJson = async () => {
    if (!(await shareFile(`muscu-${stamp}.json`, 'application/json', toJson(getData())))) return
    update((d) => ({ settings: { ...d.settings, lastExportAt: Date.now() } }))
    setMessage('Sauvegarde exportée.')
  }
  const replace = async (next: Data, done: string) => {
    try {
      await replaceAll(next)
      setMessage(done)
    } catch {
      setMessage('L’opération a échoué. Tes données n’ont pas changé.')
    }
  }
  return (
    <Page title="Réglages" back="">
      <h2>Sauvegarde</h2>
      <p className="muted">
        Tes données restent sur cet iPhone. Exporte-les de temps en temps, par exemple dans Fichiers.{' '}
        {data.settings.lastExportAt ? `Dernier export le ${formatDate(data.settings.lastExportAt, { year: 'numeric' })}.` : 'Aucun export pour l’instant.'}
      </p>
      <button className="primary" onClick={() => void exportJson()}>Exporter une sauvegarde</button>
      <button className="secondary" onClick={() => void shareFile(`muscu-${stamp}.csv`, 'text/csv', toCsv(data))}>Exporter pour un tableur (CSV)</button>
      <label className="secondary">
        Importer une sauvegarde
        <input
          type="file"
          className="hidden"
          accept=".json,application/json"
          onChange={async (e) => {
            const input = e.target
            const file = input.files?.[0]
            if (!file) return
            try {
              setPending(fromJson(await file.text()))
              setMessage('')
            } catch (error) {
              setMessage((error as Error).message)
            }
            input.value = ''
          }}
        />
      </label>
      {message && <p role="status">{message}</p>}
      <h2>Données</h2>
      <button className="text quiet" onClick={() => setErasing(true)}>Tout effacer</button>
      {pending && (
        <Confirm
          title="Remplacer tes données ?"
          text={`La sauvegarde contient ${plural(finishedSessions(pending.sessions).length, 'séance')}. Elle remplacera tout ce qui est dans l’application.`}
          label="Remplacer"
          onClose={() => setPending(null)}
          onConfirm={() => void replace(pending, 'Sauvegarde importée.')}
        />
      )}
      {erasing && (
        <Confirm
          title="Tout effacer ?"
          text="Programmes, exercices et séances seront effacés de cet iPhone. Seul un export permet de les récupérer."
          label="Tout effacer"
          onClose={() => setErasing(false)}
          onConfirm={() => void replace(emptyData(), 'Toutes les données sont effacées.')}
        />
      )}
    </Page>
  )
}
