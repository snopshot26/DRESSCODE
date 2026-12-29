import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, readdir, stat, rename, rm, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { imageSize } from 'image-size'
const files = {
  'public/models/clip-vision.onnx': '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299',
  'public/models/u2netp.onnx': '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  'public/models/labels.json': 'cea192c142661aacc29450ff3f36818255f80cd757eeaa2ee20dd130e1e0427e',
  'public/regions.json': 'e2b52b97f440ce4b06b95e52023262c017e47b47e3000225247d24eeee06c60b',
  'public/cities.json': 'ed3812b02ede74b5f6e3ac615c0e64a43bcfd3186385bf7dfd18dedd3804733e',
}
const clip = 'public/models/clip-vision.onnx'
const modelURL =
  'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/onnx/vision_model_quantized.onnx'

async function verify(name, hash) {
  const stream = createHash('sha256')
  for await (const bytes of createReadStream(name)) stream.update(bytes)
  assert.equal(stream.digest('hex'), hash, 'Unexpected asset ' + name)
}
for (const [name, hash] of Object.entries(files)) {
  try {
    await verify(name, hash)
  } catch (error) {
    if (name !== clip || error.code !== 'ENOENT') throw error
    const tmp = clip + '.' + process.pid + '.part'
    console.log('Downloading CLIP from Hugging Face (89 MB)…')
    try {
      const response = await fetch(modelURL, { signal: AbortSignal.timeout(300000) })
      if (!response.ok || !response.body) throw Error('HTTP ' + response.status, { cause: error })
      await writeFile(tmp, response.body, { flag: 'wx' })
      await verify(tmp, hash)
      await rename(tmp, clip)
    } catch (cause) {
      throw Error('CLIP download failed. Download ' + modelURL + ' to ' + clip, { cause })
    } finally {
      await rm(tmp, { force: true })
    }
  }
}
const labels = JSON.parse(await readFile('public/models/labels.json', 'utf8'))
const art = (await readdir('public/wardrobe')).filter((f) => f.endsWith('.webp'))
assert.equal(art.length, 32)
for (const image of art) {
  const info = imageSize(await readFile('public/wardrobe/' + image))
  assert.equal(info.type, 'webp')
  assert.ok(info.width > 80 && info.height > 80)
  const name = image.replace(/\.webp$/, '')
  assert.equal(labels[name].length, 512)
}
assert.equal(
  (await stat('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')).size,
  14848852,
  'Update the offline bundle sizes',
)
console.log(
  'Verified both models, CLIP vectors, city directory, WASM module and ' +
    art.length +
    ' illustrations.',
)
