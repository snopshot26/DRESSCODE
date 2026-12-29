import { backupKey, restoreSnapshot, saveSnapshot } from '../server/safeSnapshots'
import { erasurePath } from '../server/erasure'
process.umask(0o077)
const [action, file, destination] = process.argv.slice(2)
const db = process.env.DATABASE_URL || '.local/data/dresscode.sqlite'
const journal = erasurePath(db)
if (action === 'save' && file) console.log(await saveSnapshot(db, file, backupKey()))
else if (action === 'restore' && file && destination && journal)
  console.log(await restoreSnapshot(file, destination, backupKey(), journal))
else throw Error('Use save DIRECTORY or restore ARCHIVE NEW_DATABASE with the live erasure journal.')
