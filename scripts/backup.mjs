import '../packages/server/src/loadEnv.js'
import { backupNow } from '../packages/server/src/backup.js'

const result = backupNow()
console.log(`[movievibe] бэкап: ${result.dir} (${result.id})`)
