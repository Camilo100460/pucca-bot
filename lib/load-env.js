import { existsSync } from 'node:fs'

if (existsSync('.env')) {
  if (typeof process.loadEnvFile !== 'function') {
    throw new Error('Para cargar .env necesitas Node.js 20.12 o superior.')
  }
  process.loadEnvFile('.env')
}
