import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const b = await chromium.launch({ args: ['--use-angle=metal','--enable-gpu'] })
for (const date of [null, '2026 6 10']) {
const page = await b.newPage({ viewport: { width: 1280, height: 760 } })
page.on('pageerror', e => console.log('ERR', e.message))
page.on('console', m => m.type()==='error' && console.log('CERR', m.text().slice(0,200)))
await page.addInitScript(() => { navigator.getGamepads = () => []; localStorage.setItem('cl-settings', JSON.stringify({ quality: 'medium' })) })
await page.route(/^https?:/, r => r.fulfill({ status: 200, body: '{"success":false}' }))
await page.goto(pathToFileURL(resolve('dist/index.html')).href + '?test')
await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions)
await page.evaluate(() => game.title.create({ name: 'X', player: 'T', seed: 7, intro: false }))
const ok = () => page.waitForFunction(() => game.interiors.current === null && !game.changingPlace && game.renderer.chunks.pending === 0)
await ok()
await page.evaluate(() => game.time.claim('crafting:lesson'))
if (date) { const [y,m,d]=date.split(' ').map(Number); await page.evaluate(([y,m,d]) => game.time.setDate(y,m,d), [y,m,d]); await page.waitForTimeout(2500); await ok() }
await page.evaluate(() => game.devConsole.execute('time 11:00')); await page.waitForTimeout(4000); await page.evaluate(() => game.ui.close())
for (const [key, name] of [['Digit1','small'],['Digit6','big']]) {
  await page.keyboard.press(key); await page.waitForTimeout(400)
  const r = await page.evaluate(() => { const why={};
    const P = [...game.entities.world.with('player','transform')][0]
    const held = game.services.get('items:inventory').held(P)
    const cnt = {}, spots = {}
    const save = { ...P.transform }
    const I = game.interactions, at = (x,z) => ({ actor:P, held, x, z, y: game.world.surfaceY(x,z)-1 })
    const ents = (x,z) => [...game.entities.world.with('transform')].filter(e => e!==P && Math.floor(e.transform.x)===x && Math.floor(e.transform.z)===z)
    const ask = (x,z,via,out) => { const y = game.world.surfaceY(x,z)-1; P.transform.x=x-0.5; P.transform.z=z+0.5; P.transform.y=y+1
      const c = { ...at(x,z), block: game.world.getBlock(x,y,z), entities: ents(x,z), via }
      const d = I.options(c)[0]; const k = via+' '+(d? d.id+(d.idle?' ['+I.label(d,c)+']':'') : 'NOTHING'); out[k]=(out[k]??0)+1 }
    const cx=Math.floor(save.x), cz=Math.floor(save.z)
    for (let x=cx-12;x<=cx+12;x++) for (let z=cz-12;z<=cz+12;z++) { if (game.world.getBlock(x,game.world.surfaceY(x,z)-1,z)!=='core:grass') continue; ask(x,z,'key',cnt); ask(x,z,'click',cnt) }
    for (const e of game.entities.world.with('digSpot','transform')) { ask(Math.floor(e.transform.x),Math.floor(e.transform.z),'key',spots); ask(Math.floor(e.transform.x),Math.floor(e.transform.z),'click',spots) }
    const tr = {}; for (const e of game.entities.world.with('treasureSpot','transform')) ask(Math.floor(e.transform.x),Math.floor(e.transform.z),'click',tr)
    Object.assign(P.transform, save)
    for (let x=cx-12;x<=cx+12;x++) for (let z=cz-12;z<=cz+12;z++) if (game.world.getBlock(x,game.world.surfaceY(x,z)-1,z)==='core:grass') for (const e of ents(x,z)) { const k=Object.keys(e).filter(k=>!['transform','model','view','name','id','blobShadow','prefab','persistent'].includes(k)).join('+'); why[k]=(why[k]??0)+1 } return { held, cnt, spots, tr, why }
  })
  console.log(date ?? 'today', name, JSON.stringify(r, null, 1))
}
await page.close()
}
await b.close()
