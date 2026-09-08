import '../packages/server/src/loadEnv.js'

process.env.HOST = '0.0.0.0'
if (!process.env.PORT) process.env.PORT = '7777'

await import('../packages/server/src/index.js')
