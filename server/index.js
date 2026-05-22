import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { initialData } from '../src/seedData.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const dataDir = path.join(__dirname, 'data')
const dataFile = path.join(dataDir, 'petmanager.json')
const port = Number(process.env.PORT || 3030)

async function ensureStore() {
  await mkdir(dataDir, { recursive: true })

  try {
    await readFile(dataFile, 'utf8')
  } catch {
    await writeFile(dataFile, JSON.stringify(initialData, null, 2))
  }
}

async function readStore() {
  await ensureStore()
  const raw = await readFile(dataFile, 'utf8')
  return JSON.parse(raw)
}

async function writeStore(data) {
  await ensureStore()
  await writeFile(dataFile, JSON.stringify(data, null, 2))
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(payload))
}

async function readBody(request) {
  const chunks = []

  for await (const chunk of request) {
    chunks.push(chunk)
  }

  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

const server = createServer(async (request, response) => {
  try {
    if (request.method === 'OPTIONS') {
      sendJson(response, 200, { ok: true })
      return
    }

    if (request.url === '/api/health' && request.method === 'GET') {
      sendJson(response, 200, { ok: true, name: 'PetManager Pro API' })
      return
    }

    if (request.url === '/api/data' && request.method === 'GET') {
      sendJson(response, 200, await readStore())
      return
    }

    if (request.url === '/api/data' && request.method === 'PUT') {
      const payload = await readBody(request)
      await writeStore(payload)
      sendJson(response, 200, { ok: true })
      return
    }

    if (request.url === '/api/reset' && request.method === 'POST') {
      await writeStore(initialData)
      sendJson(response, 200, initialData)
      return
    }

    sendJson(response, 404, { error: 'Rota nao encontrada' })
  } catch (error) {
    sendJson(response, 500, { error: error.message })
  }
})

server.listen(port, () => {
  console.log(`PetManager Pro API em http://127.0.0.1:${port}`)
})
