import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MeshLambertMaterial, ShaderLib, SpriteMaterial, type Material } from 'three'
import { describe, expect, it } from 'vitest'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { stylize } from '../../../src/engine/render/style'
import { repoPath } from '../../helpers/content'
import { createTerrainMaterial } from '../../../src/engine/render/terrainMaterial'

type Shader = Parameters<Material['onBeforeCompile']>[0]
const compiled = (m: Material): Shader => {
  const shader = { ...ShaderLib.lambert, uniforms: {} } as Shader
  m.onBeforeCompile(shader, null as never)
  return shader
}

describe('the uniforms of a picture', () => {
  it('two sets share nothing: a write to one is not seen by the other', () => {
    const a = createSceneUniforms()
    const b = createSceneUniforms()
    for (const group of Object.keys(a) as (keyof typeof a)[])
      for (const [name, u] of Object.entries(a[group])) expect(u, `${group}.${name}`).not.toBe((b[group] as Record<string, unknown>)[name])
    a.style.uWind.value = 3
    a.snow.uSnow.value = 1
    expect(b.style.uWind.value).toBe(1)
    expect(b.snow.uSnow.value).toBe(0)
  })

  it('inside a set, what is lent is the same object: the ground reads the snow, the puddles and the water light', () => {
    const u = createSceneUniforms()
    expect(u.terrain.uSnow).toBe(u.snow.uSnow)
    expect(u.terrain.uWetness).toBe(u.puddle.uWetness)
    expect(u.terrain.uIce).toBe(u.waterLight.uIce)
    expect(u.gi.uCloudAt).toBe(u.cloud.uCloudAt)
  })

  it('a material takes the uniforms of the set it was made from', () => {
    const a = createSceneUniforms()
    const b = createSceneUniforms()
    const plain = compiled(stylize(a, new MeshLambertMaterial()))
    expect(plain.uniforms.uTime).toBe(a.style.uTime)
    expect(plain.uniforms.uTime).not.toBe(b.style.uTime)
    const ground = compiled(createTerrainMaterial(b))
    expect(ground.uniforms.uSnow).toBe(b.snow.uSnow)
    expect(ground.uniforms.uTime).toBe(b.style.uTime)
  })

  it('a sprite sinks with the rolled world, and stands nearer the camera if asked', () => {
    const u = createSceneUniforms()
    const drawn = (opts?: { nearer: number }) => {
      const m = stylize(u, new SpriteMaterial(), opts)
      const shader = { ...ShaderLib.sprite, uniforms: {} } as Shader
      m.onBeforeCompile(shader, null as never)
      return { vertex: shader.vertexShader, key: m.customProgramCacheKey() }
    }
    expect(drawn().vertex).toContain('mvPosition = viewMatrix * cw;')
    expect(drawn().vertex).not.toContain('normalize(mvPosition.xyz)')
    expect(drawn({ nearer: 0.7 }).vertex).toContain('normalize(mvPosition.xyz) * 0.700')
    expect(drawn({ nearer: 0.7 }).key).not.toBe(drawn().key)
  })

  it('no module of the engine keeps a uniform object of its own for all to write into', () => {
    const found: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) walk(path)
        else if (/\.tsx?$/.test(name) && /^export const \w+Uniforms\s*=\s*\{/m.test(readFileSync(path, 'utf8'))) found.push(path)
      }
    }
    walk(repoPath('src/engine'))
    expect(found).toEqual([])
  })
})
