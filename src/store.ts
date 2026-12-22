/** État en mémoire, enregistré dans IndexedDB à chaque modification. */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { useSyncExternalStore } from 'react'
import { emptyData, type Data, type Exercise, type Meso, type Program, type Session, type Settings } from './model'

interface Schema extends DBSchema {
  exercises: { key: string; value: Exercise }
  programs: { key: string; value: Program }
  mesos: { key: string; value: Meso }
  sessions: { key: string; value: Session }
  settings: { key: string; value: Settings }
}

const COLLECTIONS = ['exercises', 'programs', 'mesos', 'sessions'] as const
type Collection = (typeof COLLECTIONS)[number]
const STORES = [...COLLECTIONS, 'settings'] as const

let db: IDBPDatabase<Schema>
let data: Data = emptyData()
let saveError = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useData = (): Data => useSyncExternalStore(subscribe, () => data)
export const useSaveError = (): boolean => useSyncExternalStore(subscribe, () => saveError)
export const getData = (): Data => data

export async function openStore(): Promise<void> {
  db = await openDB<Schema>('muscu', 1, {
    upgrade(database) {
      for (const name of STORES)
        if (name === 'settings') database.createObjectStore(name)
        else database.createObjectStore(name, { keyPath: 'id' })
    },
  })
  const [exercises, programs, mesos, sessions, settings] = await Promise.all([
    db.getAll('exercises'),
    db.getAll('programs'),
    db.getAll('mesos'),
    db.getAll('sessions'),
    db.get('settings', 'main'),
  ])
  data = { exercises, programs, mesos, sessions, settings: settings ?? emptyData().settings }
  emit()
  void navigator.storage?.persist?.()
}

/** Applique une modification : écrit seulement les éléments changés, en une transaction. */
export function update(change: (current: Data) => Partial<Data>): void {
  const before = data
  data = { ...before, ...change(before) }
  emit()
  void persist(before, data)
}

async function persist(before: Data, after: Data): Promise<void> {
  try {
    const tx = db.transaction(STORES, 'readwrite')
    for (const name of COLLECTIONS) {
      if (before[name] === after[name]) continue
      const old = new Map<string, unknown>(before[name].map((x) => [x.id, x]))
      for (const item of after[name]) {
        if (old.get(item.id) !== item) void tx.objectStore(name).put(item as never)
        old.delete(item.id)
      }
      for (const id of old.keys()) void tx.objectStore(name).delete(id)
    }
    if (before.settings !== after.settings) void tx.objectStore('settings').put(after.settings, 'main')
    await tx.done
  } catch {
    saveError = true
    emit()
  }
}

/** Remplace toutes les données. Rien ne change si l'écriture échoue. */
export async function replaceAll(next: Data): Promise<void> {
  const tx = db.transaction(STORES, 'readwrite')
  for (const name of COLLECTIONS) {
    void tx.objectStore(name).clear()
    for (const item of next[name]) void tx.objectStore(name).put(item as never)
  }
  void tx.objectStore('settings').put(next.settings, 'main')
  await tx.done
  data = next
  saveError = false
  emit()
}

/** Remplace l'élément de même id, ou l'ajoute. */
export function upsert<K extends Collection>(name: K, item: Data[K][number]): void {
  update((d) => {
    const list = d[name] as { id: string }[]
    const exists = list.some((x) => x.id === item.id)
    return { [name]: exists ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item] }
  })
}

export function remove(name: Collection, id: string): void {
  update((d) => ({ [name]: (d[name] as { id: string }[]).filter((x) => x.id !== id) }))
}
