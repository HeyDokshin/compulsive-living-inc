import { useEffect, useRef, useState, ui, type PluginApi } from '@sdk'
import { catchSpray } from '@shared/catchSpray'
import type { SpeciesDef } from './index'
import { portraitMaterial } from './portraitMaterial'

/** A flounder or a ray is tipped towards us so far (radians): its back is what it is known by. */
const TIPPED = 0.95

// Use the real mesh in a small independent shot. No world curvature, fog or underwater tint.
export function CatchPreview({ api, fish }: { api: PluginApi; fish: SpeciesDef }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const T = api.render.three
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!context) return
    const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    renderer.setSize(900, 450, false)
    const scene = new T.Scene()
    const camera = new T.OrthographicCamera(-1.12, 1.12, 0.56, -0.56, 0.01, 12)
    camera.position.set(0, 0.75, 4)
    camera.lookAt(0, 0, 0)
    const key = new T.DirectionalLight(0xfff4df, 2.15)
    key.position.set(4, 6, 5)
    const pivot = new T.Group()
    scene.add(key, new T.HemisphereLight(0xffffff, 0xc2dbda, 1.85), pivot)
    const model = api.render.models.voxel(fish.model, { scale: 1, shadow: false })
    const { mat, wet, beat, sizeUniform } = portraitMaterial(api, fish.model)
    const droplets = new T.Group()
    scene.add(droplets)
    const spray = catchSpray(T, droplets, () => -0.57)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const start = () => {
      if (!model.children.length || pivot.children.length) return
      model.traverse((m) => {
        if (m instanceof T.Mesh) {
          // Keep this context's buffer listeners off the shared model cache.
          m.geometry = m.geometry.clone()
          m.material = mat
        }
      })
      const box = new T.Box3().setFromObject(model)
      const size = box.getSize(new T.Vector3())
      if (size.length() === 0) return
      sizeUniform.value.set(Math.max(0.01, size.x), Math.max(0.01, size.y), Math.max(0.01, size.z))
      model.position.sub(box.getCenter(new T.Vector3()))
      const tip = api.registry('models').get(fish.model)?.fish?.body.flat ? TIPPED : 0
      const lean = new T.Group()
      lean.rotation.x = tip
      lean.add(model)
      pivot.add(lean)
      const [tall, deep] = [size.y * Math.cos(tip) + size.z * Math.sin(tip), size.z * Math.cos(tip) + size.y * Math.sin(tip)]
      const scale = Math.min(1.69 / Math.hypot(size.x, deep), 0.78 / (tall + 0.21 * deep))
      const begin = performance.now()
      let prev = 0
      let emitted = false
      const draw = () => {
        const t = reduced ? 1 : (performance.now() - begin) / 1000
        const ease = 1 - (1 - Math.min(t / 0.78, 1)) ** 3
        beat.value = t * 5
        wet.value = 0.74 + 0.16 * Math.exp(-t * 1.1)
        // Show the same release of water during the rising portrait, since
        // the discovery/full-pocket dialog already covers the island shot.
        if (!reduced && !emitted && t >= 0.09) {
          emitted = true
          spray.burst({ x: 0, y: -0.2, z: 0.08 }, { x: 0, y: 1.1, z: 0 }, 0.9)
        }
        if (!reduced) spray.update(Math.min(0.065, t - prev))
        prev = t
        pivot.rotation.y = -0.31 + 1.36 * (1 - ease) + 0.18 * Math.sin(t * 1.6)
        pivot.rotation.z = 0.14 * (1 - ease) + 0.035 * Math.sin(t * 2)
        pivot.position.y = -0.36 * (1 - ease) + 0.035 * Math.sin(t * 2.7)
        pivot.scale.setScalar(scale * (0.6 + 0.4 * ease))
        renderer.render(scene, camera)
        if (!reduced) frame = requestAnimationFrame(draw)
      }
      draw()
      setReady(true)
    }
    model.addEventListener('childadded', start)
    start()
    return () => {
      cancelAnimationFrame(frame)
      model.removeEventListener('childadded', start)
      model.traverse((m) => {
        if (m instanceof T.Mesh && m.material === mat) m.geometry.dispose()
      })
      spray.dispose()
      mat.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }, [api, fish])
  return (
    <div class="catch-model">
      {!ready && <ui.AsyncIcon src={api.ui.itemIcon(fish.id)} size={110} />}
      <canvas ref={ref} style={{ opacity: ready ? 1 : 0 }} />
    </div>
  )
}
