// Compulsive Living 0.100.2: keeps a copy of the game for playing without a network.
const CACHE = 'compulsive-living-0.100.2'
const MODELS = 'compulsive-living-models'
const FILES = ["./","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable-512.png"]
const NAMES = ["./models/balloons-3g5MIDfI.glb","./models/beacon-C9HOBmUm.glb","./models/boy-CmBcTNzG.glb","./models/boy_light-D5wyYP1k.glb","./models/bruno-DzbPF2at.glb","./models/bruno_light-DbeX48ls.glb","./models/bublik-BYF33osi.glb","./models/bublik_light-qD39at04.glb","./models/curly-679k6M6K.glb","./models/curly_light-B5sThjn5.glb","./models/furniture-BBPQElIE.glb","./models/furniture_more-DevWPo-F.glb","./models/garden-C2hoNYLr.glb","./models/gvozdik-BZJpXCd5.glb","./models/gvozdik_light-D_Ugevaa.glb","./models/hall-DIUHDaPH.glb","./models/hearthwood-sAtM2tw0.glb","./models/iriska-CLmCuBfo.glb","./models/iriska_light-BzJ18pww.glb","./models/iya-BSyH6sa5.glb","./models/iya_light-D6UKZkdu.glb","./models/kapa-CazXQTMX.glb","./models/kapa_light-Cp5e3qnN.glb","./models/khlyastik-D38ghujh.glb","./models/khlyastik_light-CL03ULp2.glb","./models/klever-DeNAG-jm.glb","./models/klever_light-CdPvQWzb.glb","./models/klyaksa-C1OAuqYF.glb","./models/klyaksa_light-CepfdXn0.glb","./models/kolyuchka-C_nzg6q4.glb","./models/kolyuchka_light-Cltr5_Hn.glb","./models/koritsa-D6ToKttj.glb","./models/koritsa_light-DNH7hWCd.glb","./models/kuvshinka-xOr7yCmo.glb","./models/kuvshinka_light-Cy5gyJU1.glb","./models/lilies-DDY9ENgv.glb","./models/lukyan-BQknnUNM.glb","./models/lukyan_light-1WndMJav.glb","./models/maggie-B2jGiH-D.glb","./models/maggie_light--xxhnJhj.glb","./models/market-CvC4Zvn3.glb","./models/minerals-DMM_AJbD.glb","./models/mira-CdpbMofs.glb","./models/mira_light-DJd8kX9z.glb","./models/mossroof-DGZ8TAHB.glb","./models/mosswood-DxbwtmGx.glb","./models/myata-CQsyga-x.glb","./models/myata_light-57j3Ks6l.glb","./models/osya-BW9ENeJH.glb","./models/osya_light-DlRmXeSD.glb","./models/pip-DkU1ytXo.glb","./models/pip_light-D8hoBXv8.glb","./models/plants-BBGf9hi3.glb","./models/plyos-3_u479SS.glb","./models/plyos_light-BCaZTmvx.glb","./models/ponchik-mGCDLaPf.glb","./models/ponchik_light-BbsmxWFJ.glb","./models/professor-CGoolLgs.glb","./models/professor_light-ZQ3fpesy.glb","./models/pugovka-Bk0Z23I_.glb","./models/pugovka_light-CeCCSZV3.glb","./models/ruin-BRe1LDbu.glb","./models/runa-DyiAhIk7.glb","./models/runa_light-mPLD8_Y2.glb","./models/ryabinka-Cy04S_jI.glb","./models/ryabinka_light-DnQNXIvi.glb","./models/sailor-BQqUvWOG.glb","./models/sailor_light-BsUhHv0A.glb","./models/shopfront-BhaU187U.glb","./models/sticks-DCfx_6va.glb","./models/timber_haven--fGQNRMz.glb","./models/tosha-8kUgoZ7D.glb","./models/tosha_light-DAIWECT5.glb","./models/trees-BqHiq0Gb.glb","./models/trees_fine-aha2yb-M.glb","./models/trees_small-B2bCMmDF.glb","./models/walks-BqZjptZz.glb","./models/wharfside-CBrpo3qw.glb","./models/zefirka-D-NnqOc1.glb","./models/zefirka_light-B0zUgEby.glb"]
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()))
})
async function tidy() {
  for (const key of await caches.keys()) if (key.startsWith('compulsive-living-') && key !== CACHE && key !== MODELS) await caches.delete(key)
  const kept = await caches.open(MODELS)
  const now = new Set(NAMES.map((name) => new URL(name, self.registration.scope).href))
  for (const req of await kept.keys()) if (!now.has(req.url)) await kept.delete(req)
  await self.clients.claim()
}
self.addEventListener('activate', (e) => e.waitUntil(tidy()))
async function model(e) {
  const req = e.request
  const kept = await caches.open(MODELS)
  const hit = await kept.match(req)
  if (hit) return hit
  const res = await fetch(req)
  // (the page has it as it comes, and sees that it does)
  if (res.ok) e.waitUntil(kept.put(req, res.clone()).catch(() => {}))
  return res
}
async function file(e) {
  const kept = await caches.open(CACHE)
  const key = e.request.mode === 'navigate' ? './' : e.request
  try {
    const res = await fetch(e.request)
    if (res.ok) e.waitUntil(kept.put(key, res.clone()).catch(() => {}))
    return res
  } catch (error) {
    const hit = await kept.match(key, { ignoreSearch: true })
    if (hit) return hit
    throw error
  }
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  e.respondWith(/\/models\/[^/]+$/.test(url.pathname) ? model(e) : file(e))
})
async function keep() {
  const kept = await caches.open(MODELS)
  for (const name of NAMES) {
    if (await kept.match(name)) continue
    // (one that does not come does not keep the others)
    const res = await fetch(name).catch(() => null)
    if (res?.ok) await kept.put(name, res)
  }
}
self.addEventListener('message', (e) => {
  if (e.data === 'keep') e.waitUntil(keep().catch(() => {}))
})
