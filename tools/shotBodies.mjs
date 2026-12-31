/**
 * Who is in the picture without a body: characters come out of files, and until theirs is read they are a shadow on the ground
 * (`SkinnedLibrary`). Run in the page of the game (nothing from outside the function may be used), or given a scene of three.js.
 * @param {{ traverseVisible(each: (o: any) => void): void }} [scene]
 * @returns {string[]} the ids of their models
 */
export function bodiless(scene) {
  /** @type {string[]} */
  const waiting = []
  // (whoever is out of the picture is not visible: nobody waits for them)
  ;(scene ?? /** @type {any} */ (globalThis).game.renderer.scene).traverseVisible((/** @type {any} */ o) => {
    if (o.userData.skinned && !o.children.length) waiting.push(o.name)
  })
  return waiting
}
