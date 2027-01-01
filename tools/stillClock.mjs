/**
 * The page's own time and chance, so that two runs of one scene are one picture (HEY-263).
 *
 * `install` runs in the page before the game: frames come a sixtieth of a second apart, only while somebody asks for them
 * (`stillClock.run`, `until`, `during`), and `Math.random` starts from a seed, anew in each frame: one that asks for more
 * numbers (three numbers every node of a material) changes nothing in the frames after. Between two frames everything on its way is
 * waited for (workers, files, pictures, the graphics card), and what the workers answer is handed over in the order it was
 * asked for. Shaders are linked at once, not whenever the driver is ready.
 *
 * Not so for characters stepped from moment to moment (`castStage.mjs`): those seconds wait for nothing, the graphics card's answers
 * come when they come. They and what is shot after them in the same run are a little apart: compare them in a run of their own.
 */

/** Runs in the page: it can use nothing from this file. */
export function install({ start, seed }) {
  const FRAME = 1000 / 60
  const real = { now: performance.now.bind(performance), Date, Worker, setTimeout: setTimeout.bind(globalThis) }
  let now = 0

  // chance
  let state = seed
  let scene = seed
  let nth = 0
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  // time
  performance.now = () => now
  globalThis.Date = class extends Date {
    constructor(...given) {
      if (given.length) super(...given)
      else super(start + now)
    }
    static now() {
      return Math.floor(start + now)
    }
  }

  let last = 0
  const timers = new Map()
  const later =
    (every) =>
    (fn, ms, ...given) => {
      const wait = Math.max(every ? 1 : 0, Number(ms) || 0)
      timers.set(++last, { at: now + wait, every: every ? wait : 0, run: () => typeof fn === 'function' && fn(...given) })
      return last
    }
  globalThis.setTimeout = later(false)
  globalThis.setInterval = later(true)
  globalThis.clearTimeout = globalThis.clearInterval = (id) => void timers.delete(id)
  let frames = new Map()
  globalThis.requestAnimationFrame = (fn) => (frames.set(++last, fn), last)
  globalThis.cancelAnimationFrame = (id) => void frames.delete(id)

  /**
   * What is on its way, in the order it was asked for: files, pictures, answers of workers. It is handed over in that order,
   * one at a time, whichever came first.
   */
  let coming = []
  const ask = (more) => {
    const one = { here: false, give: null, ...more }
    coming.push(one)
    return one
  }
  const counted = (owner, name) => {
    const own = owner?.[name]
    if (!own) return
    owner[name] = function (...given) {
      return new Promise((done, fail) => {
        const one = ask()
        const here = (give) => ((one.give = give), (one.here = true))
        Promise.resolve(own.apply(this, given)).then(
          (x) => here(() => done(x)),
          (e) => here(() => fail(e)),
        )
      })
    }
  }
  for (const name of ['fetch', 'createImageBitmap']) counted(globalThis, name)
  counted(HTMLImageElement.prototype, 'decode')
  for (const kind of [Blob, Response]) for (const name of ['arrayBuffer', 'blob', 'json', 'text']) counted(kind.prototype, name)
  counted(ReadableStreamDefaultReader.prototype, 'read')
  for (const name of ['compile', 'instantiate', 'compileStreaming', 'instantiateStreaming']) counted(WebAssembly, name)
  counted(globalThis.SubtleCrypto?.prototype, 'digest')
  counted(document.fonts, 'load')
  const toBlob = HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob = function (done, ...how) {
    const one = ask()
    toBlob.call(this, (blob) => ((one.give = () => done(blob)), (one.here = true)), ...how)
  }
  /** Whoever listens for a picture (`load`, `error`) hears of it in turn, not from the browser. */
  const listeners = new WeakMap()
  const { addEventListener, removeEventListener } = EventTarget.prototype
  const PICTURE = ['load', 'error']
  HTMLImageElement.prototype.addEventListener = function (kind, fn, ...how) {
    if (!PICTURE.includes(kind)) return addEventListener.call(this, kind, fn, ...how)
    if (!listeners.has(this)) listeners.set(this, new Map())
    listeners.get(this).set(fn, kind)
  }
  HTMLImageElement.prototype.removeEventListener = function (kind, fn, ...how) {
    if (!listeners.get(this)?.delete(fn)) removeEventListener.call(this, kind, fn, ...how)
  }
  for (const kind of PICTURE)
    Object.defineProperty(HTMLImageElement.prototype, `on${kind}`, {
      configurable: true,
      set(fn) {
        if (fn) this.addEventListener(kind, fn)
      },
    })
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...src,
    set(value) {
      const one = ask()
      for (const kind of PICTURE)
        addEventListener.call(
          this,
          kind,
          (e) => {
            one.give = () => [...(listeners.get(this) ?? [])].forEach(([fn, wants]) => wants === kind && fn.call(this, e))
            one.here = true
          },
          { once: true },
        )
      src.set.call(this, value)
    },
  })
  /** The same for a handler of the browser's storage: `ends` are the other ways it may go. */
  const inTurn = (owner, name, kind, ends) =>
    Object.defineProperty(owner, name, {
      configurable: true,
      set(fn) {
        const one = ask()
        const here = (give) => () => ((one.give ??= give), (one.here = true))
        for (const end of ends) this.addEventListener(end, here(null))
        this.addEventListener(kind, (e) => here(() => fn.call(this, e))())
      },
    })
  inTurn(IDBOpenDBRequest.prototype, 'onsuccess', 'success', ['error', 'blocked'])
  inTurn(IDBTransaction.prototype, 'oncomplete', 'complete', ['error', 'abort'])

  globalThis.Worker = class extends real.Worker {
    constructor(...given) {
      super(...given)
      super.onmessage = (e) => {
        const one = coming.find((a) => a.worker === this && a.id === e.data?.id && !a.here)
        if (one) Object.assign(one, { here: true, give: () => this.told?.(e) })
        else this.told?.(e)
      }
    }
    set onmessage(fn) {
      this.told = fn
    }
    get onmessage() {
      return this.told
    }
    postMessage(message, ...how) {
      // (a world to bake in is only told, not answered)
      if (message?.id !== undefined && message.kind !== 'world') ask({ worker: this, id: message.id })
      super.postMessage(message, ...how)
    }
    terminate() {
      coming = coming.filter((a) => a.worker !== this)
      super.terminate()
    }
  }

  // sound has a clock of its own too, and chooses by chance what to play: a key pressed would wake it
  globalThis.AudioContext = undefined

  // what CSS moves goes by the browser's clock: it is where it was going at once
  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style')
    style.textContent = `*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important;
      animation-duration: 1ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important }`
    document.head.append(style)
  })

  // the graphics card
  const cards = []
  /** Has the card answered this? */
  let answers = []
  const context = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...how) {
    const gl = context.call(this, kind, ...how)
    if (gl && kind === 'webgl2' && !cards.includes(gl)) {
      cards.push(gl)
      const extension = gl.getExtension.bind(gl)
      gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? null : extension(name))
      // (how long something took is another matter: that may be told whenever it is known)
      const begin = gl.beginQuery.bind(gl)
      gl.beginQuery = (kind, query) => {
        if (kind === gl.ANY_SAMPLES_PASSED)
          answers.push(() => gl.isContextLost() || !gl.isQuery(query) || gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE))
        begin(kind, query)
      }
      const fence = gl.fenceSync.bind(gl)
      gl.fenceSync = (...how) => {
        const sync = fence(...how)
        answers.push(() => gl.isContextLost() || !gl.isSync(sync) || gl.clientWaitSync(sync, 0, 0) !== gl.TIMEOUT_EXPIRED)
        return sync
      }
    }
    return gl
  }

  const { port1, port2 } = new MessageChannel()
  const turns = []
  port1.onmessage = () => turns.shift()()
  /** The browser gets a turn. */
  const turn = () => new Promise((done) => (turns.push(done), port2.postMessage(0)))
  const LATE = 60_000
  /** What has not come about after so much of the game's time never will. */
  const PATIENCE = 60_000
  /** What the browser tells nobody about (a store being opened, a module) gets a moment too, while the game starts. */
  let calm = 20
  async function arrived() {
    let from = real.now()
    let since = 0
    for (let quiet = 0; quiet < 3;) {
      await turn()
      const first = coming[0]
      if (answers.length) {
        answers = answers.filter((told) => !told())
        if (real.now() - from > LATE) throw new Error('still clock: a minute without an answer of the graphics card')
        if (answers.length) await new Promise((done) => real.setTimeout(done, 1))
      } else if (first?.here) {
        coming.shift()
        first.give?.()
        from = real.now()
      } else if (first) {
        if (real.now() - from > LATE) throw new Error(`still clock: a minute without an answer, ${coming.length} are waited for`)
        await new Promise((done) => real.setTimeout(done, 1))
      } else {
        since ||= real.now()
        if (!calm || real.now() - since >= calm) quiet++
        else await new Promise((done) => real.setTimeout(done, 1))
        continue
      }
      quiet = 0
      since = 0
    }
  }

  async function frame() {
    now += FRAME
    state = Math.imul(scene ^ ++nth, 0x9e3779b1)
    const due = [...timers].filter(([, t]) => t.at <= now).sort(([a, x], [b, y]) => x.at - y.at || a - b)
    for (const [id, t] of due) {
      if (!timers.has(id)) continue
      if (t.every) t.at = Math.max(now, t.at + t.every)
      else timers.delete(id)
      t.run()
      await Promise.resolve()
    }
    await arrived()
    const all = frames
    frames = new Map()
    for (const fn of all.values()) fn(now)
    for (const gl of cards) if (!gl.isContextLost()) gl.finish()
    await arrived()
  }

  globalThis.stillClock = {
    /** Go on for so many milliseconds. */
    async run(ms) {
      for (let n = Math.round(ms / FRAME); n > 0; n--) await frame()
    },
    /** Go on until it is so. */
    async until(so, timeoutMs) {
      const from = real.now()
      const began = now
      while (!so()) {
        if (real.now() - from > timeoutMs || now - began > PATIENCE)
          throw new Error(`still clock: waited ${Math.round((now - began) / 1000)} s of the game for ${so}`)
        await frame()
      }
    },
    /** Go on while something takes its time. */
    async during(work) {
      if (typeof work?.then !== 'function') return work
      const its = { over: false }
      const over = () => void (its.over = true)
      work.then(over, over)
      await Promise.resolve()
      while (!its.over) await frame()
      return work
    },
    /** The game has started: from here on only what is known to be coming is waited for. */
    started() {
      calm = 0
    },
    /** Chance anew, so that a scene does not depend on those before it. */
    seed(text) {
      scene = nth = 0
      for (const c of text) scene = (Math.imul(scene, 31) + c.codePointAt(0)) | 0
      state = scene
    },
  }
}

/** A function for the page by its text (Playwright sends the text of a function, and calls it with what is given: no value is ever written into code). */
const inPage = (text) => Object.assign(() => {}, { toString: () => text })

/** `page.evaluate`, `waitForFunction` and `waitForTimeout` of a page whose clock is still: they wind it themselves. */
export async function still(page, { start = Date.UTC(2026, 5, 15, 10), seed = 7 } = {}) {
  await page.addInitScript(install, { start, seed })
  const evaluate = page.evaluate.bind(page)
  page.evaluate = (fn, arg) => evaluate(inPage(`(arg) => stillClock.during((${fn})(arg))`), arg)
  page.waitForFunction = (fn, arg, { timeout = 30_000 } = {}) =>
    evaluate(inPage(`([arg, timeout]) => stillClock.until(() => (${fn})(arg), timeout)`), [arg, timeout])
  page.waitForTimeout = (ms) => evaluate((ms) => globalThis.stillClock.run(ms), ms)
}
