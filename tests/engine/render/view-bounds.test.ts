import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { ballOf, growBall } from '../../../src/engine/render/viewBounds'

it('holds all a view draws, in the frame of the view', () => {
  const view = new Group()
  view.position.set(50, 3, 50)
  view.rotation.y = 1
  const post = new Mesh(new BoxGeometry(1, 4, 1), new MeshBasicMaterial())
  post.position.y = 2
  view.add(post)
  const ball = ballOf(view)!
  expect([ball.x, ball.y, ball.z].map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 2, 0])
  expect(ball.r).toBeCloseTo(Math.hypot(0.5, 2, 0.5))
})

it('counts copies placed by matrices, and says when there is nothing yet', () => {
  expect(ballOf(new Group())).toBeNull()
  const row = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 2)
  row.setMatrixAt(0, new Matrix4().makeTranslation(-5, 0, 0))
  row.setMatrixAt(1, new Matrix4().makeTranslation(5, 0, 0))
  expect(ballOf(new Group().add(row))!.r).toBeGreaterThan(5.4)
})

it('grows round one piece after another', () => {
  const o = new Vector3()
  const one = growBall(null, o, 1, 0, 0, 0, 2)
  expect(one).toEqual({ x: 0, y: 0, z: 0, r: 2 })
  expect(growBall(one, o, 1, 0.5, 0, 0, 1)).toBe(one) // inside it
  const two = growBall(one, o, 1, 6, 0, 0, 2)
  expect(two).toEqual({ x: 3, y: 0, z: 0, r: 5 })
  expect(growBall(one, o, 10, 1, 0, 0, 1)).toEqual({ x: 1, y: 0, z: 0, r: 10 })
})
