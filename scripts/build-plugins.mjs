import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import JSZip from 'jszip'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGINS_DIR = path.join(ROOT_DIR, 'plugins')
const DIST_DIR = path.join(ROOT_DIR, 'dist')
const PACKAGES_DIR = path.join(DIST_DIR, 'packages')
const THUMBS_DIR = path.join(DIST_DIR, 'thumbs')
const PUBLIC_KEY_PATH = path.join(ROOT_DIR, 'public-key.pem')
const PRIVATE_KEY_PATH =
  process.env.GUIBIAO_PLUGIN_SIGNING_KEY_PATH ||
  path.join(os.homedir(), '.guibiao', 'chart-plugin-signing-key.pem')

const FIXED_ZIP_DATE = new Date('2026-01-01T00:00:00.000Z')

const PLUGIN_ORDER = [
  'funnel',
  'scatter',
  'area',
  'stacked',
  'combo',
  'heatmap',
  'radar',
  'treemap',
  'sunburst',
  'waterfall',
  'sankey',
  'gauge',
  'boxplot',
  'map',
  'gantt'
]

/** 递归按对象键字典序排列，用于生成与宿主完全一致的规范化清单摘要。 */
function sortObjectKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeys)
  }
  if (value && typeof value === 'object') {
    const sorted = {}
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) {
        sorted[key] = sortObjectKeys(value[key])
      }
    }
    return sorted
  }
  return value
}

export function canonicalizeManifest(manifest) {
  const clone = { ...manifest }
  delete clone.signature
  return JSON.stringify(sortObjectKeys(clone))
}

export function computeContentSha256(manifest, scriptCode, thumbBuffer) {
  const canonicalManifest = canonicalizeManifest(manifest)
  return crypto
    .createHash('sha256')
    .update(Buffer.from(canonicalManifest, 'utf8'))
    .update(Buffer.from([0]))
    .update(Buffer.from(scriptCode, 'utf8'))
    .update(Buffer.from([0]))
    .update(thumbBuffer)
    .digest('hex')
}

export function buildSignaturePayload(id, version, contentSha256) {
  return Buffer.from(`guibiao-chart-plugin:v1:${id}:${version}:${contentSha256}`, 'utf8')
}

async function main() {
  if (!fs.existsSync(PRIVATE_KEY_PATH)) {
    throw new Error(`未找到签名私钥: ${PRIVATE_KEY_PATH}`)
  }
  const privateKeyPem = fs.readFileSync(PRIVATE_KEY_PATH, 'utf8')
  const publicKeyPem = fs.readFileSync(PUBLIC_KEY_PATH, 'utf8')

  fs.rmSync(DIST_DIR, { recursive: true, force: true })
  fs.mkdirSync(PACKAGES_DIR, { recursive: true })
  fs.mkdirSync(THUMBS_DIR, { recursive: true })

  const availableDirs = fs
    .readdirSync(PLUGINS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)

  const orderedIds = [
    ...PLUGIN_ORDER.filter((id) => availableDirs.includes(id)),
    ...availableDirs.filter((id) => !PLUGIN_ORDER.includes(id)).sort()
  ]

  const indexEntries = []

  for (const id of orderedIds) {
    const dir = path.join(PLUGINS_DIR, id)
    const rawManifest = JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8'))
    if (rawManifest.id !== id) {
      throw new Error(`插件目录名 ${id} 与 pack.json id ${rawManifest.id} 不一致`)
    }

    const entryPath = path.join(dir, 'plugin.ts')
    const bundle = await build({
      entryPoints: [entryPath],
      bundle: true,
      write: false,
      format: 'cjs',
      platform: 'neutral',
      target: 'es2020',
      minifySyntax: true,
      legalComments: 'none'
    })
    const scriptCode = bundle.outputFiles[0].text

    const thumbPath = path.join(dir, rawManifest.thumb)
    const thumbBuffer = fs.readFileSync(thumbPath)
    const thumbExt = path.extname(rawManifest.thumb)

    const contentSha256 = computeContentSha256(rawManifest, scriptCode, thumbBuffer)
    const payload = buildSignaturePayload(rawManifest.id, rawManifest.version, contentSha256)
    const signature = crypto.sign(null, payload, privateKeyPem).toString('base64')

    const verified = crypto.verify(null, payload, publicKeyPem, Buffer.from(signature, 'base64'))
    if (!verified) {
      throw new Error(`插件 ${id} 签名自检失败`)
    }

    const signedManifest = {
      ...rawManifest,
      signature
    }

    const zip = new JSZip()
    zip.file('pack.json', `${JSON.stringify(signedManifest, null, 2)}\n`, { date: FIXED_ZIP_DATE })
    zip.file('plugin.js', scriptCode, { date: FIXED_ZIP_DATE })
    zip.file(rawManifest.thumb, thumbBuffer, { date: FIXED_ZIP_DATE })

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 }
    })

    const zipSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex')
    const zipFileName = `${rawManifest.id}-${rawManifest.version}-chart-plugin.zip`
    fs.writeFileSync(path.join(PACKAGES_DIR, zipFileName), zipBuffer)

    const distThumbName = `${rawManifest.id}${thumbExt}`
    fs.writeFileSync(path.join(THUMBS_DIR, distThumbName), thumbBuffer)

    indexEntries.push({
      id: rawManifest.id,
      name: rawManifest.name,
      version: rawManifest.version,
      description: rawManifest.description,
      author: rawManifest.author,
      aiFieldHint: rawManifest.aiFieldHint,
      pickerVisible: rawManifest.pickerVisible,
      thumbUrl: `./thumbs/${distThumbName}`,
      packageUrl: `./packages/${zipFileName}`,
      packageSize: zipBuffer.length,
      zipSha256,
      contentSha256,
      signed: true
    })
  }

  const indexData = {
    schemaVersion: 1,
    updatedAt: '2026-12-19T00:00:00Z',
    plugins: indexEntries
  }
  fs.writeFileSync(path.join(DIST_DIR, 'plugins-index.json'), `${JSON.stringify(indexData, null, 2)}\n`)
  console.log(`Built and signed ${indexEntries.length} chart plugins into dist/`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
