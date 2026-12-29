import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import {
  mkdir,
  readFile,
  writeFile,
  rm,
  mkdtemp,
  cp,
  copyFile,
  access,
  chmod,
  readdir,
} from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { existsSync } from 'node:fs'

const windows = process.argv.includes('--windows')
const platform = windows ? 'win32' : 'linux'
if (process.platform !== platform || process.arch !== 'x64')
  throw Error('Build on ' + platform + ' x64.')
const binary = windows ? 'node.exe' : 'node'
const launcher = windows ? 'start-dresscode.cmd' : 'start-dresscode.sh'
const out = 'DRESSCODE'
const runtime = process.execPath
const license = process.env.NODE_LICENSE || resolve(dirname(runtime), windows ? 'LICENSE' : '../LICENSE')
await access(license)
execFileSync(runtime, ['scripts/studio.mjs'], { stdio: 'inherit' })
await mkdir('delivery', { recursive: true })
await mkdir('.local', { recursive: true })
const root = await mkdtemp('.local/' + platform + '-')
const dir = join(root, out)
const target = join(dir, 'runtime')
try {
  await mkdir(target, { recursive: true })
  const { metafile } = await build({
    entryPoints: [
      'server/start.ts',
      'scripts/partner.ts',
      'scripts/partner-example.ts',
      'scripts/edition.ts',
      'scripts/pilot.ts',
      'scripts/snapshot.ts',
      'scripts/private-snapshot.ts',
    ],
    entryNames: '[name]',
    bundle: true,
    metafile: true,
    platform: 'node',
    target: 'node24',
    format: 'esm',
    external: ['pg-native'],
    outdir: target,
    outExtension: { '.js': '.mjs' },
    banner: {
      js: 'import {createRequire as runtimeRequire} from "node:module";import {dirname as runtimeDir} from "node:path";import {fileURLToPath as runtimeFile} from "node:url";const require=runtimeRequire(import.meta.url),__filename=runtimeFile(import.meta.url),__dirname=runtimeDir(__filename);',
    },
  })
  const deps = new Set()
  for (const f of Object.keys(metafile.inputs).filter((n) => n.startsWith('node_modules/'))) {
    let folder = dirname(f)
    while (folder.startsWith('node_modules/')) {
      if (existsSync(join(folder, 'package.json'))) {
        const data = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'))
        if (data.name) {
          deps.add(folder)
          break
        }
      }
      folder = dirname(folder)
    }
  }
  const notices = []
  for (const folder of [...deps].sort()) {
    const meta = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'))
    const files = (await readdir(folder)).filter((name) =>
      /^(licen[cs]e|copyright|notice)([.\-_].*)?$/i.test(name),
    )
    const lines = await Promise.all(
      files.map((name) => readFile(join(folder, name), 'utf8').catch(() => '')),
    )
    notices.push(
      meta.name +
        ' ' +
        meta.version +
        ' · ' +
        JSON.stringify(meta.license) +
        '\n' +
        (lines.join('\n') || 'https://www.npmjs.com/package/' + meta.name + '/v/' + meta.version),
    )
  }
  await writeFile(join(target, 'THIRD-PARTY-NOTICES.txt'), notices.join('\n\n'))
  await Promise.all([
    cp('dist', join(dir, 'dist'), { recursive: true }),
    copyFile(runtime, join(target, binary)),
    copyFile(license, join(target, 'NODE-LICENSE.txt')),
    copyFile(launcher, join(dir, launcher)),
    copyFile('.env.example', join(dir, '.env.example')),
    copyFile('docs/dresscode.nginx.conf.example', join(dir, 'dresscode.nginx.conf.example')),
    copyFile('docs/vision-benchmark.json', join(dir, 'vision-benchmark.json')),
    copyFile('delivery/DRESSCODE-studio.html', join(dir, 'DRESSCODE-studio.html')),
    ...['performance-web.json', 'performance-android.json'].map((n) =>
      copyFile(join('docs', n), join(dir, n)),
    ),
    ...['LAUNCH', 'PARTNERS', 'OPERATION', 'MODELS', 'IMAGERY', 'STUDIO', 'SECURITY-READINESS'].map(
      (n) => copyFile('docs/' + n + '.md', join(dir, n + '.md')),
    ),
  ])
  if (windows) {
    const archive = resolve('delivery/DRESSCODE-windows-x64.zip')
    execFileSync('tar.exe', ['-a', '-cf', archive, '-C', root, out])
    console.log(archive)
  } else {
    await chmod(join(dir, 'start-dresscode.sh'), 0o755)
    await chmod(join(target, binary), 0o755)
    execFileSync('tar', ['-C', root, '-czf', resolve('delivery/DRESSCODE-linux-x64.tar.gz'), out])
    console.log('delivery/DRESSCODE-linux-x64.tar.gz')
  }
} finally {
  await rm(root, { recursive: true, force: true })
}
