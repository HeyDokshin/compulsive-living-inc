// Types for what this mod adds (only for the editor: the game doesn't read this file).
import '@sdk'

declare module '@sdk' {
  interface Components {
    'beehives:state'?: { jars: number }
  }
}
