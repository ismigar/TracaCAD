import test from 'node:test'
import assert from 'node:assert/strict'
import { access, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const exists = async (p) => access(p).then(() => true, () => false)
const previouslyBundled = ['compiled-text-locales.json','compiled-format-locales.json','compiled-calendar-tables.json']

test('instantània amb localització independent i sense taules d’origen no acreditat', async (t) => {
  let dest = root
  if (!(await exists(path.join(root,'src','release-intl.js')))) {
    dest = await mkdtemp(path.join(tmpdir(), 'traca-intl-test-'))
    t.after(() => rm(dest, {recursive:true, force:true}))
    await mkdir(path.join(dest,'src'))
    await writeFile(path.join(dest, 'package.json'), '{"type":"module"}')
    const fixture = ['compiled-format.js','compiled-date.js','compiled-text.js','graph-editor.js',
      'compiled-text-patterns.js','gh-date.js','compiled-arithmetic-catalog.json', ...previouslyBundled]
    await Promise.all(fixture.map((name) => copyFile(path.join(root,'src',name),path.join(dest,'src',name))))
    const { stageReleaseLocales } = await import('../scripts/stage-release-locales.mjs')
    const result = await stageReleaseLocales(dest)
    assert.equal(result.localeIds > 100, true)
    assert.deepEqual(result.supportedCalendars, [0,1,5,11,13,15])
    await assert.rejects(() => stageReleaseLocales(root), /instantània separada/)
  }
  for (const name of previouslyBundled) assert.equal(await exists(path.join(dest,'src',name)), false)

  const stagedImport = (file) => import(pathToFileURL(path.join(dest,'src',file)))
  const { formatText } = await stagedImport('compiled-format.js')
  const { resolveLocale } = await stagedImport('release-intl.js')
  const { textFunctions } = await stagedImport('compiled-text.js')
  const { dateFunctions, ghCalendars } = await stagedImport('compiled-date.js')
  const errors = [], p = { reportItemError: (message) => errors.push(message) }, work = { consume() {} }
  const format = (culture, template, value) => formatText([template,culture,value],2,p,work)[0]
  assert.equal(resolveLocale(1027), 'ca-ES')
  assert.equal(resolveLocale(3082), 'es-ES')
  assert.equal(resolveLocale(127), '')
  assert.equal(format(1027, '{0:N2}', 12345.6), '12.345,60')
  assert.equal(format(1027, '{0:#,##0.000}', 12345.6), '12.345,600')
  assert.equal(format('ca-ES', '{0:F1}', -3.2), '-3,2')
  assert.equal(format(1033, '{0:N2}', 12345.6), '12,345.60')
  assert.equal(format(1033, '{0:C2}', 12), '$12.00')
  assert.equal(format(1033, '{0:P1}', 0.125), '12.5%')
  assert.equal(format(1081, '{0:N0}', 1234567), '12,34,567')
  assert.equal(format(1025, '{0:N1}', -12.3),
    new Intl.NumberFormat('ar-SA', {numberingSystem:'latn',minimumFractionDigits:1,maximumFractionDigits:1}).format(-12.3))
  assert.equal(format(127, '{0:G}', Infinity), 'Infinity')
  assert.deepEqual(textFunctions.Component_Casing(['ışık',1055]), ['IŞIK','ışık'])
  assert.equal(format(999999, '{0:N2}', 20), null)
  assert.match(errors.pop(), /999999/)
  assert.equal(format(3, '{0:C2}', 12), null)
  assert.match(errors.pop(), /Moneda no verificada/)

  const date = (cal,y,m,d) => dateFunctions.Component_CreateDateExotic([y,m,d], {...p,ghCalendar:cal})[0]
  assert.equal(ghCalendars.find((cal)=>cal.id===4).name, 'Um al-Qura · no verificat')
  assert.equal(date(0,2000,2,29).iso, '2000-02-29T00:00:00.0000001Z')
  assert.equal(date(0,1900,2,29), null)
  assert.equal(date(0,1,1,1).ticks, '1')
  assert.equal(date(0,9999,12,31).iso, '9999-12-31T00:00:00.0000001Z')
  assert.equal(date(1,1582,10,4).iso, '1582-10-14T00:00:00.0000001Z')
  assert.equal(date(1,1,1,3).ticks, '1')
  assert.equal(date(1,1,1,2), null)
  assert.equal(date(5,2544,1,1).iso, '2001-01-01T00:00:00.0000001Z')
  assert.equal(date(11,1,4,30), null)
  assert.equal(date(11,1,5,1).iso, '2019-05-01T00:00:00.0000001Z')
  assert.equal(date(13,4334,1,1).iso, '2001-01-01T00:00:00.0000001Z')
  assert.equal(date(15,1,1,1).iso, '1912-01-01T00:00:00.0000001Z')
  assert.equal(date(4,1447,1,1), null)
  assert.match(errors.pop(), /Um al-Qura/)
  assert.equal(date(999,2026,1,1), null)
  assert.match(errors.pop(), /codi 999/)
})
