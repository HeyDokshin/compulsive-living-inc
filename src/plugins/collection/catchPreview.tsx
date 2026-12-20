import { useEffect, useRef, useState, ui, type PluginApi } from '@sdk'
import type { SpeciesDef } from './index'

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
    const model = api.render.voxelModel(fish.model, { scale: 1, shadow: false })
    const mat = new T.MeshLambertMaterial({ vertexColors: true })
    const beat = { value: 0 }
    const length = { value: 1 }
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.beat = beat
      shader.uniforms.span = length
      shader.vertexShader =
        'uniform float beat,span;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
       float tail=clamp(.5-position.x/span,0.,1.);
       transformed.z+=.042*span*tail*tail*sin(beat-4.*tail);`,
        )
    }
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
      length.value = Math.max(0.01, size.x)
      model.position.sub(box.getCenter(new T.Vector3()))
      pivot.add(model)
      const scale = Math.min(1.69 / Math.hypot(size.x, size.z), 0.78 / (size.y + 0.21 * size.z))
      const begin = performance.now()
      const draw = () => {
        const t = reduced ? 1 : (performance.now() - begin) / 1000
        const ease = 1 - (1 - Math.min(t / 0.78, 1)) ** 3
        beat.value = t * 5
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
