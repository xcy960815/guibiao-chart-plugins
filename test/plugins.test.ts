import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue | undefined }

const sortObjectKeys = (value: JsonValue | undefined): JsonValue | undefined => {
  if (Array.isArray(value)) return value.map((item) => sortObjectKeys(item) ?? null)
  if (value && typeof value === 'object') {
    const sorted: { [key: string]: JsonValue | undefined } = {}
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = sortObjectKeys(value[key])
    }
    return sorted
  }
  return value
}

const computeContentSha256 = (
  manifest: Record<string, JsonValue | undefined>,
  scriptCode: string,
  thumbBuffer: Buffer
): string => {
  const clone = { ...manifest }
  delete clone.signature
  const canonical = JSON.stringify(sortObjectKeys(clone))
  return crypto
    .createHash('sha256')
    .update(Buffer.from(canonical, 'utf8'))
    .update(Buffer.from([0]))
    .update(Buffer.from(scriptCode, 'utf8'))
    .update(Buffer.from([0]))
    .update(thumbBuffer)
    .digest('hex')
}

const buildSignaturePayload = (id: string, version: string, contentSha256: string): Buffer =>
  Buffer.from(`guibiao-chart-plugin:v1:${id}:${version}:${contentSha256}`, 'utf8')

const ROOT_DIR = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT_DIR, 'dist')
const PUBLIC_KEY_PEM = fs.readFileSync(path.join(ROOT_DIR, 'public-key.pem'), 'utf8')

describe('guibiao-chart-plugins packages', () => {
  it('builds and signs all 15 official chart plugins with valid Ed25519 signatures and CJS exports', async () => {
    const index = JSON.parse(fs.readFileSync(path.join(DIST_DIR, 'plugins-index.json'), 'utf8'))
    expect(index.schemaVersion).toBe(1)
    expect(index.plugins).toHaveLength(15)

    for (const entry of index.plugins) {
      const zipPath = path.resolve(DIST_DIR, entry.packageUrl)
      const thumbPath = path.resolve(DIST_DIR, entry.thumbUrl)
      expect(fs.existsSync(zipPath)).toBe(true)
      expect(fs.existsSync(thumbPath)).toBe(true)

      const zipBuffer = fs.readFileSync(zipPath)
      expect(zipBuffer.length).toBe(entry.packageSize)
      expect(zipBuffer.length).toBeLessThanOrEqual(512 * 1024)

      const actualZipSha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex')
      expect(actualZipSha256).toBe(entry.zipSha256)

      const zip = await JSZip.loadAsync(zipBuffer)
      const manifestText = await zip.file('pack.json')?.async('string')
      const scriptCode = await zip.file('plugin.js')?.async('string')
      expect(manifestText).toBeTruthy()
      expect(scriptCode).toBeTruthy()

      const manifest = JSON.parse(manifestText!)
      expect(manifest.id).toBe(entry.id)
      expect(manifest.version).toBe(entry.version)
      expect(Array.isArray(manifest.echartsModules)).toBe(true)
      expect(manifest.echartsModules.length).toBeGreaterThan(0)
      expect(Array.isArray(manifest.fields)).toBe(true)

      const thumbBuffer = await zip.file(manifest.thumb)?.async('nodebuffer')
      expect(thumbBuffer).toBeTruthy()

      const contentSha256 = computeContentSha256(manifest, scriptCode!, thumbBuffer!)
      expect(contentSha256).toBe(entry.contentSha256)

      const payload = buildSignaturePayload(manifest.id, manifest.version, contentSha256)
      const validSig = crypto.verify(null, payload, PUBLIC_KEY_PEM, Buffer.from(manifest.signature, 'base64'))
      expect(validSig).toBe(true)

      // 验证 new Function CommonJS 加载契约
      const mod: { exports: Record<string, Function> } = { exports: {} }
      const fn = new Function('module', 'exports', scriptCode!)
      fn(mod, mod.exports)
      expect(typeof mod.exports.validateFields).toBe('function')
      expect(typeof mod.exports.render).toBe('function')

      // 空字段校验应当返回非空错误提示
      expect(mod.exports.validateFields(0, 0, manifest.name)).not.toBe('')
    }
  })
})
