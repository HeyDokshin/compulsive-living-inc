/** fit_character.mjs says at once what it cannot do: two runs of Blender come first and the files last. */
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { repoPath } from '../helpers/content'

it('a folder that is not there is told of before Blender is called', () => {
  const out = join(tmpdir(), 'no-such-folder', 'pip.glb')
  const { status, stderr } = spawnSync(process.execPath, [repoPath('tools/models/fit_character.mjs'), 'pip', out, '--python', 'no-such-python'], {
    encoding: 'utf8',
  })
  expect(status).not.toBe(0)
  expect(stderr).toContain(`no folder ${join(tmpdir(), 'no-such-folder')}`)
})
