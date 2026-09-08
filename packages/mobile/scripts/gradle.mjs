// Кроссплатформенный запуск Gradle Wrapper: на Windows нужен gradlew.bat, иначе ./gradlew.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const androidDir = path.resolve(here, '../android')

if (!fs.existsSync(androidDir)) {
  console.error('Нет папки android/. Сначала выполните: npm run sync:android')
  process.exit(1)
}

const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew'
const tasks = process.argv.slice(2)

if (tasks.length === 0) {
  console.error('Укажите задачу Gradle, например: assembleDebug')
  process.exit(1)
}

const result = spawnSync(wrapper, tasks, {
  cwd: androidDir,
  stdio: 'inherit',
  shell: process.platform === 'win32'
})

if (result.error) {
  console.error(`Не удалось запустить Gradle: ${result.error.message}`)
  console.error('Нужны JDK 21 и Android SDK (ANDROID_HOME).')
  process.exit(1)
}

process.exit(result.status ?? 1)
