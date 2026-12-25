import { Color, DoubleSide, MeshLambertMaterial, type BufferGeometry, type Texture } from 'three'

/** What a glTF thing is drawn with: its shape, its picture and its relief. */
export interface Drawn {
  geometry: BufferGeometry
  /** Its picture, if it has one (else the colours are in the vertices). */
  map: Texture | null
  /** The fine relief of its surface, if it has one. */
  normalMap: Texture | null
}

/** The soft material of a glTF thing, its picture drawn `bright` times brighter. */
export const plainMaterial = (model: Drawn, bright: number) =>
  new MeshLambertMaterial({
    color: new Color().setScalar(bright),
    map: model.map,
    normalMap: model.normalMap,
    vertexColors: !!model.geometry.getAttribute('color'),
    flatShading: !model.geometry.getAttribute('normal'),
    side: DoubleSide,
    userData: { shared: true },
  })
