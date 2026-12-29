import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const notices = [
  'Baku map · © OpenStreetMap contributors · https://www.openstreetmap.org/copyright · Geofabrik Azerbaijan · The modified extract baku.json is distributed under ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/',
  'DRESSCODE · Assets and libraries',
  'City and time zone data — GeoNames, https://www.geonames.org/ · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/. The regions.json index joins cities15000 to admin1CodesASCII by country and rounded coordinates, preferring exact names. The cities15000 extract includes city names and alternate spellings, countries, city centers rounded to two decimal places, and time zones.',
  'Weather summaries use forecasts from Open-Meteo, https://open-meteo.com/. On request, DRESSCODE summarizes conditions through the selected hour.',
  'CLIP ViT-B/32 · https://huggingface.co/Xenova/clip-vit-base-patch32 · https://github.com/openai/CLIP',
  'U²-Net · https://github.com/xuebinqin/U-2-Net · u2netp.onnx from https://github.com/danielgatis/rembg/releases/tag/v0.0.0',
]
for (const name of ['CLIP', 'ORT', 'U2NET']) {
  const file = 'public/models/LICENSE-' + name + '.txt'
  notices.push(file + '\n' + (await readFile(file, 'utf8')))
}
const packages = [
  '@fontsource-variable/manrope',
  '@fontsource/prata',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'leaflet',
  'three',
  '@simplewebauthn/browser',
  'idb',
  'image-size',
  'zod',
  'flatbuffers',
  'long',
  'protobufjs',
  ...[
    'app',
    'geolocation',
    'camera',
    'core',
    'filesystem',
    'keyboard',
    'status-bar',
    'share',
    'ios',
    'android',
  ].map((k) => '@capacitor/' + k),
  ...['window', 'core', 'precaching', 'routing', 'strategies', 'cacheable-response'].map(
    (k) => 'workbox-' + k,
  ),
]
const groups = new Map()
for (const name of packages) {
  const root = join('node_modules', name)
  const meta = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const license = (
    await readFile(join(root, name === '@simplewebauthn/browser' ? 'LICENSE.md' : 'LICENSE'), 'utf8')
  ).trim()
  groups.set(license, [...(groups.get(license) || []), name + ' ' + meta.version])
}
for (const [license, names] of groups) notices.push(names.join(', ') + '\n' + license)
await writeFile('public/licenses.txt', notices.join('\n\n').replaceAll('\r\n', '\n') + '\n')
