import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

// Корень монорепо (packages/server/src → ../../..). Файл .env должен лежать там.
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
dotenv.config({ path: path.join(projectRoot, '.env') })
