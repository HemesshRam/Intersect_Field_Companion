import { openDB } from 'idb'

const DB_NAME = 'intersect-field-companion'
const DB_VERSION = 1

const STORES = {
  visits: 'visits',
  outlets: 'outlets',
}

let databasePromise

function getDatabase() {
  if (!databasePromise) {
    databasePromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORES.visits)) {
          const visitStore = db.createObjectStore(STORES.visits, {
            keyPath: 'visit_id',
          })

          visitStore.createIndex('sync_status', 'sync_status')
          visitStore.createIndex('bdm_code', 'bdm_code')
          visitStore.createIndex('updated_at', 'updated_at')
        }

        if (!db.objectStoreNames.contains(STORES.outlets)) {
          db.createObjectStore(STORES.outlets, {
            keyPath: 'outlet_code',
          })
        }
      },
    }).catch((error) => {
      databasePromise = null
      throw error
    })
  }

  return databasePromise
}

export async function saveLocalVisit(visit) {
  if (!visit?.visit_id || !visit?.bdm_code || !visit?.outlet_code) {
    throw new Error('Visit ID, BDM code and outlet code are required')
  }

  const db = await getDatabase()
  const existing = await db.get(STORES.visits, visit.visit_id)

  const record = {
    ...existing,
    ...visit,
    sync_status: existing?.sync_status || 'PENDING',
    created_at: existing?.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  await db.put(STORES.visits, record)
  return record
}

export async function getLocalVisit(visitId) {
  if (!visitId) return null

  const db = await getDatabase()
  return (await db.get(STORES.visits, visitId)) || null
}

export async function getLocalVisits(bdmCode) {
  if (!bdmCode) return []

  const db = await getDatabase()
  const records = await db.getAllFromIndex(
    STORES.visits,
    'bdm_code',
    bdmCode
  )

  return records.sort(
    (a, b) => new Date(b.updated_at) - new Date(a.updated_at)
  )
}

export async function getPendingLocalVisits(bdmCode) {
  const records = await getLocalVisits(bdmCode)

  return records.filter((visit) =>
    ['PENDING', 'SYNCING', 'FAILED'].includes(visit.sync_status)
  )
}

export async function updateLocalVisit(visitId, changes) {
  const db = await getDatabase()
  const existing = await db.get(STORES.visits, visitId)

  if (!existing) {
    throw new Error('Local visit not found')
  }

  const updated = {
    ...existing,
    ...changes,
    updated_at: new Date().toISOString(),
  }

  await db.put(STORES.visits, updated)
  return updated
}

export async function deleteLocalVisit(visitId) {
  const db = await getDatabase()
  await db.delete(STORES.visits, visitId)
}

export async function cacheAssignedOutlets(outlets) {
  if (!Array.isArray(outlets)) {
    throw new Error('Outlets must be an array')
  }

  const db = await getDatabase()
  const tx = db.transaction(STORES.outlets, 'readwrite')

  await Promise.all([
    ...outlets.map((outlet) => tx.store.put(outlet)),
    tx.done,
  ])
}

export async function getCachedOutlets() {
  const db = await getDatabase()
  return db.getAll(STORES.outlets)
}

export async function clearCachedOutlets() {
  const db = await getDatabase()
  await db.clear(STORES.outlets)
}
