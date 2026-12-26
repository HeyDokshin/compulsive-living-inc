/**
 * The game's own small pictures (`ui.Icon`), 24 × 24: a rounded line in the colour of the words beside it and flat
 * fills of a few shared tones. Each picture is a list of parts, drawn one over another; what a part is painted
 * with stands before its path:
 *
 * - `#ffcc33 M…` filled with a tone, and a line round it;
 * - `~#ffcc33 M…` the tone alone (a highlight, a stripe);
 * - `- M…` the line alone;
 * - `. M…` filled with the colour of the words.
 *
 * The same paths are drawn into the page as SVG (`Icon.tsx`) and on a canvas (`drawIcon`, the maps' chips).
 */

import { MORE_EMOJI, MORE_ICONS } from './iconsMore'

import { FEELING_EMOJI, FEELINGS } from './iconFaces'

const GOLD = '#ffc94d'
const RED = '#f4697c'
const LEAF = '#86cf72'
const SKY = '#84cbf5'
const CREAM = '#fff4dd'
const WOOD = '#dfa368'
const LILAC = '#b9a2f2'
const GREY = '#d3d8e0'
const CLAY = '#ee9160'
const TEAL = '#5fcdb4'

/** A circle. */
const o = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
/** A rectangle with round corners. */
const b = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`

const HEART = 'M12 20.2C6.6 16.4 3 13.2 3 9.1 3 6.3 5.1 4.3 7.7 4.3c1.8 0 3.3.9 4.3 2.5 1-1.6 2.5-2.5 4.3-2.5C18.9 4.3 21 6.3 21 9.1c0 4.1-3.6 7.3-9 11.1Z'
const STAR = 'M12 2.9l2.7 5.7 6.2.8-4.6 4.3 1.2 6.2-5.5-3-5.5 3 1.2-6.2L3.1 9.4l6.2-.8Z'
const CLOUD = 'M7.2 18.5a4.2 4.2 0 0 1-.5-8.4 5.6 5.6 0 0 1 10.8-.6 4.5 4.5 0 0 1-.4 9Z'
const HIGH_CLOUD = 'M7.2 14.5a3.9 3.9 0 0 1-.5-7.7 5.5 5.5 0 0 1 10.6-.6 4.2 4.2 0 0 1-.4 8.3Z'
const BELL = 'M5 17.2c1.5-1.4 1.8-3 1.8-6.2a5.2 5.2 0 0 1 10.4 0c0 3.2.3 4.8 1.8 6.2Z'
const WAVES = '- M2.8 20.4q2.3-2 4.6 0t4.6 0 4.6 0 4.6 0'

export const ICONS = {
  /** A whistle: the money of the island. */
  coin: [
    `${GOLD} ${o(12, 12, 9.6)}`,
    `~#ffe29a ${o(12, 12, 7.4)}`,
    '. M17.9 7.6h-6.7a4.7 4.7 0 1 0 4.6 5.8l2.1-1.6a.9.9 0 0 0 .4-.7V8.4a.8.8 0 0 0-.4-.8Z',
    `~#ffe29a ${o(11.2, 12.4, 1.7)}`,
  ],
  leaf: [`${TEAL} M4.6 19.4C2.6 10.4 8.2 4.2 20 4c.4 11.4-5.4 17.6-15.4 15.4Z`, '- M4.2 19.8 13.6 10.4M10 14v-3.6M10 14h3.8'],
  heart: [`${RED} ${HEART}`, '~#ffc0c9 M6 9.3c0-1.3.8-2.2 2-2.2'],
  heartEmpty: [`- ${HEART}`],
  star: [`${GOLD} ${STAR}`],
  starEmpty: [`- ${STAR}`],
  check: ['- M4.8 12.8l4.7 4.7L19.4 7.2'],
  cross: ['- M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6'],
  plus: ['- M12 5v14M5 12h14'],
  minus: ['- M5 12h14'],
  left: ['- M19 12H5.4M11 5.8 4.8 12l6.2 6.2'],
  right: ['- M5 12h13.6M13 5.8l6.2 6.2-6.2 6.2'],
  up: ['- M12 19V5.4M5.8 11 12 4.8l6.2 6.2'],
  down: ['- M12 5v13.6M5.8 13l6.2 6.2 6.2-6.2'],
  turnLeft: ['- M5.2 9.2a7.6 7.6 0 1 1-.7 4.6M4.6 4.4v5.2h5.2'],
  mirrorX: ['- M12 3v2.4M12 8.6v2.2M12 13.6v2.2M12 18.8V21', '. M8.6 7 3 17h5.6Z', '- M15.4 7 21 17h-5.6Z'],
  mirrorY: ['- M3 12h2.4M8.6 12h2.2M13.6 12h2.2M18.8 12H21', '. M7 8.6 17 3v5.6Z', '- M7 15.4 17 21v-5.6Z'],
  turnRight: ['- M18.8 9.2a7.6 7.6 0 1 0 .7 4.6M19.4 4.4v5.2h-5.2'],
  search: [`${SKY} ${o(10.4, 10.4, 6.4)}`, '- M15.2 15.2l5 5'],
  lock: ['- M7.6 10.6V8a4.4 4.4 0 0 1 8.8 0v2.6', `${GOLD} ${b(4.8, 10.4, 14.4, 10, 3)}`, '- M12 14.4v2.4'],
  gear: [
    `${GREY} M18.6 9.8 L21.2 10.5 L21.2 13.5 L18.6 14.2 L18.3 15.1 L19.5 17.5 L17.5 19.5 L15.1 18.3 L14.2 18.6 L13.5 21.2 L10.5 21.2 L9.8 18.6 L8.9 18.3 L6.5 19.5 L4.5 17.5 L5.7 15.1 L5.4 14.2 L2.8 13.5 L2.8 10.5 L5.4 9.8 L5.7 8.9 L4.5 6.5 L6.5 4.5 L8.9 5.7 L9.8 5.4 L10.5 2.8 L13.5 2.8 L14.2 5.4 L15.1 5.7 L17.5 4.5 L19.5 6.5 L18.3 8.9Z`,
    `- ${o(12, 12, 2.8)}`,
  ],
  warning: [`${GOLD} M10.3 4.4 2.9 17.3a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.4a2 2 0 0 0-3.4 0Z`, '- M12 9.4v4.4M12 17v.1'],
  bulb: [`${GOLD} M8.8 16.4c-2-1.4-3.2-3.4-3.2-5.8a6.4 6.4 0 0 1 12.8 0c0 2.4-1.2 4.4-3.2 5.8Z`, '- M9.4 20h5.2'],
  clock: [`${CREAM} ${o(12, 12, 9)}`, '- M12 7v5.2l3.4 2'],
  calendar: [
    `${CREAM} ${b(3.6, 5, 16.8, 15.4, 3.6)}`,
    `${RED} M3.6 10V8.6A3.6 3.6 0 0 1 7.2 5h9.6a3.6 3.6 0 0 1 3.6 3.6V10Z`,
    '- M8 3v3.4M16 3v3.4M8 14.4h.1M12 14.4h.1M16 14.4h.1',
  ],
  lifebuoy: [
    `#ffffff ${o(12, 12, 9.4)}`,
    `~${RED} M8.4 3.3a9.4 9.4 0 0 1 7.2 0l-1.8 4.3a4.8 4.8 0 0 0-3.6 0ZM8.4 20.7a9.4 9.4 0 0 0 7.2 0l-1.8-4.3a4.8 4.8 0 0 1-3.6 0ZM3.3 8.4a9.4 9.4 0 0 0 0 7.2l4.3-1.8a4.8 4.8 0 0 1 0-3.6ZM20.7 8.4a9.4 9.4 0 0 1 0 7.2l-4.3-1.8a4.8 4.8 0 0 0 0-3.6Z`,
    `- ${o(12, 12, 9.4)}`,
    `${SKY} ${o(12, 12, 4.4)}`,
  ],
  pin: [`${RED} M12 21.4C8 17.2 5.2 13.8 5.2 10a6.8 6.8 0 0 1 13.6 0c0 3.8-2.8 7.2-6.8 11.4Z`, `${CREAM} ${o(12, 10, 2.5)}`],
  /** Where one stands. */
  me: [`#ffa24a M20.4 3.6 14 20.6l-3.2-7.4-7.4-3.2Z`],
  flag: [`${RED} M6 4.4c4-2 7.4 2 12.6 0v9c-5.2 2-8.6-2-12.6 0Z`, '- M6 3.4v17.8'],
  map: [`${CREAM} M3.4 6.4 9 4l6 2.4L20.6 4v13.6L15 20l-6-2.4L3.4 20Z`, `~${LEAF} M4.6 7.2 8 5.8V11l-3.4 2.6Z`, '- M9 4v13.6M15 6.4V20'],
  compass: [`${CREAM} ${o(12, 12, 9)}`, `${RED} M15.8 8.2l-2 5.6-5.6 2 2-5.6Z`],
  island: [
    `${GOLD} M4.4 18.4c1.2-3 4-4.4 7.6-4.4s6.4 1.4 7.6 4.4Z`,
    '- M12.4 14c0-3 .4-5 1.4-7',
    `${LEAF} M13.8 7c-1.6-3-4.8-3.4-7-1.6 2.6 0 4.6.4 7 1.6Zm0 0c1.4-3 4.8-3 6.4-.8-2.4-.4-4.4-.2-6.4.8Z`,
    '- M2.8 21q2.3-1.6 4.6 0t4.6 0 4.6 0 4.6 0',
  ],
  house: [
    `${CREAM} M5.4 10.4V18a2.4 2.4 0 0 0 2.4 2.4h8.4a2.4 2.4 0 0 0 2.4-2.4v-7.6L12 5Z`,
    `${RED} M12 3 2.8 10.8l1.8 2L12 6.6l7.4 6.2 1.8-2Z`,
    `${WOOD} M9.8 20.4v-4.2a2.2 2.2 0 0 1 4.4 0v4.2Z`,
  ],
  shop: [
    `${CREAM} M5 11.4v6.8a2.2 2.2 0 0 0 2.2 2.2h9.6a2.2 2.2 0 0 0 2.2-2.2v-6.8Z`,
    `${RED} M4.8 4h14.4l2 5.4a3 3 0 0 1-6 .6 3.2 3.2 0 0 1-6.4 0 3 3 0 0 1-6-.6Z`,
    `~${CREAM} M9.4 5h1.6v5a1.4 1.4 0 0 1-1.6 0ZM13 5h1.6v5a1.4 1.4 0 0 1-1.6 0Z`,
    '- M9.8 20.4v-4.6h4.4v4.6',
  ],
  museum: [`${GREY} M12 3 3 8v2.4h18V8Z`, `${CREAM} M5.4 10.4h3.2v7H5.4ZM10.4 10.4h3.2v7h-3.2ZM15.4 10.4h3.2v7h-3.2Z`, `${GREY} ${b(3, 17.4, 18, 3.2, 1.2)}`],
  office: [
    '- M12 8V2.8',
    `${RED} M12 3h4.8L15.6 5l1.2 1.8H12Z`,
    `${CREAM} M4 20.4v-7.6h4V10a4 4 0 0 1 8 0v2.8h4v7.6Z`,
    '- M10.4 20.4v-3.6h3.2v3.6M12 11v.1M6.4 16v.1M17.6 16v.1',
  ],
  box: [`${WOOD} ${b(3.4, 8.8, 17.2, 11.6, 2.4)}`, `${CREAM} ${b(2.6, 5, 18.8, 4.6, 1.8)}`, '- M9.4 13.4h5.2'],
  board: ['- M7 20.6V17M17 20.6V17', `${WOOD} ${b(3, 4, 18, 13, 2.4)}`, `~${CREAM} M6.4 7.2h5v6.4h-5Z`, `~${GOLD} M13.4 7.2h4.2v4h-4.2Z`],
  lighthouse: [
    `${CREAM} M9 9h6l1.8 11.4H7.2Z`,
    `~${RED} M8.7 12h6.6l.4 3H8.2Z`,
    `${GOLD} M9.4 5.4h5.2V9H9.4Z`,
    `${RED} M8.6 5.4 12 2.8l3.4 2.6Z`,
    '- M5.8 7 3 6M5.8 9 3 10M18.2 7 21 6M18.2 9l2.8 1M5.4 20.4h13.2',
  ],
  pier: ['- M6 11v7M12 11v7M18 11v7', `${WOOD} ${b(2.8, 7.4, 18.4, 3.8, 1.4)}`, WAVES],
  anchor: [
    `${SKY} ${o(12, 5.4, 2.2)}`,
    '- M12 7.8v12.6M8.4 11h7.2M4.4 13.4c.4 4.2 3.4 7 7.6 7s7.2-2.8 7.6-7M4.4 13.4l-1.2 2M4.4 13.4l2.2 1M19.6 13.4l1.2 2M19.6 13.4l-2.2 1',
  ],
  boat: [
    `${CREAM} M12.8 3.4v10H19c-.6-4.4-2.6-7.8-6.2-10Z`,
    `${RED} M10.4 6.4v7H5.6c.4-3 2-5.4 4.8-7Z`,
    `${WOOD} M3.6 13.6h16.8c-.4 2.6-1.8 4.4-3.8 5.2H7.4c-2-.8-3.4-2.6-3.8-5.2Z`,
    '- M2.8 21.4q2.3-1.4 4.6 0t4.6 0 4.6 0 4.6 0',
  ],
  tent: [`${LEAF} M12 4.4 2.8 19.6h18.4Z`, `${CREAM} M12 11l-3.8 8.6h7.6Z`, '- M12 4.4l1.4-1.8M12 4.4l-1.4-1.8'],
  door: [`${WOOD} ${b(5.6, 3, 12.8, 18, 2.6)}`, '- M15 12.4v.1M9 7h6M3.6 21h16.8'],
  bag: [
    '- M8.6 7.4V6a3.4 3.4 0 0 1 6.8 0v1.4',
    `${CLAY} M7.6 7h8.8a3 3 0 0 1 3 2.6l1 8a2.6 2.6 0 0 1-2.6 3H6.2a2.6 2.6 0 0 1-2.6-3l1-8a3 3 0 0 1 3-2.6Z`,
    `${CREAM} M8.4 13.4h7.2v3.4H8.4Z`,
  ],
  basket: [
    '- M6.4 11c0-4.8 2.4-7.4 5.6-7.4s5.6 2.6 5.6 7.4',
    `${WOOD} M3.4 11h17.2l-1.6 7.4a2.6 2.6 0 0 1-2.6 2H7.6a2.6 2.6 0 0 1-2.6-2Z`,
    '- M8.8 14v3.4M12 14v3.4M15.2 14v3.4',
  ],
  gift: [
    `${LILAC} M4.8 11.4h14.4v7a2.2 2.2 0 0 1-2.2 2.2H7a2.2 2.2 0 0 1-2.2-2.2Z`,
    `${LILAC} ${b(3, 7.4, 18, 4.4, 1.6)}`,
    `~${GOLD} M10.6 8.4h2.8v11.2h-2.8Z`,
    '- M12 7.2C10.4 3 6.4 2.6 6.6 5.2c.2 1.6 2.6 2 5.4 2 2.8 0 5.2-.4 5.4-2C17.6 2.6 13.6 3 12 7.2Z',
  ],
  letter: [`${CREAM} ${b(2.8, 5.2, 18.4, 13.8, 3)}`, '- M3.8 7.4l6.6 5.4a2.6 2.6 0 0 0 3.2 0l6.6-5.4', `${RED} ${o(12, 14.6, 1.5)}`],
  scroll: [
    `${CREAM} M7 3.6h10.4a2.4 2.4 0 0 1 2.4 2.4v1.8h-3.2v10.4a2.4 2.4 0 0 1-2.4 2.4H5.6A2.4 2.4 0 0 0 8 18.2V6a2.4 2.4 0 0 0-1-2.4Z`,
    '- M11 9h2.6M11 12.4h2.6M5.6 20.6a2.4 2.4 0 0 1-2.4-2.4V17H8',
  ],
  book: [
    `${TEAL} M12 6.4C9.8 4.8 6.6 4.4 3 5v13c3.6-.6 6.8-.2 9 1.4 2.2-1.6 5.4-2 9-1.4V5c-3.6-.6-6.8-.2-9 1.4Z`,
    `~${CREAM} M5 7c2.2-.2 4.2.2 6 1.4v8.2c-1.8-1-3.8-1.4-6-1.2ZM19 7c-2.2-.2-4.2.2-6 1.4v8.2c1.8-1 3.8-1.4 6-1.2Z`,
    '- M12 6.4v13',
  ],
  pencil: [`${GOLD} M4 20l1-4.6L15.6 4.8a2.4 2.4 0 0 1 3.4 0l.2.2a2.4 2.4 0 0 1 0 3.4L8.6 19Z`, '- M13.6 6.8l3.6 3.6'],
  speech: [
    `${CREAM} M12 4.2c5.2 0 9 2.9 9 6.9s-3.8 6.9-9 6.9c-.9 0-1.8-.1-2.6-.3L5 20.4l.6-4.1C4 15 3 13.2 3 11.1c0-4 3.8-6.9 9-6.9Z`,
    '- M8.2 11.2h.1M12 11.2h.1M15.8 11.2h.1',
  ],
  bell: [`${GOLD} ${BELL}`, '- M10 20.2c1.2.9 2.8.9 4 0M12 5.8V3.4'],
  bellOff: [`- ${BELL}`, '- M4 3.6 20 20.4'],
  people: [
    `${SKY} M13.6 19.6c.2-3.8 1.6-5.8 3.6-5.8 2.4 0 3.8 2.2 4 5.8Z`,
    `${CREAM} ${o(16.9, 9.7, 2.6)}`,
    `${LEAF} M2.8 20.2c.2-4.6 2.2-7 5.6-7s5.4 2.4 5.6 7Z`,
    `${CREAM} ${o(8.4, 7.7, 3.6)}`,
  ],
  fish: [
    `${SKY} M2.8 12c2.4-4.2 5.8-6 9.6-5.6 2 .2 3.8 1.4 5 3l3.8-2.6v10.4L17.4 14.6c-1.2 1.6-3 2.8-5 3-3.8.4-7.2-1.4-9.6-5.6Z`,
    '- M7.4 10.8v.1M12 9.6c1 1.6 1 3.2 0 4.8',
  ],
  bug: [
    '- M7 10 3.6 8M7 13.6H3M7.6 17l-3 2.4M17 10l3.4-2M17 13.6h4M16.4 17l3 2.4M10 5 8.4 2.8M14 5l1.6-2.2',
    `${RED} M12 6.6c3.6 0 5.6 3 5.6 7s-2.2 7-5.6 7-5.6-3-5.6-7 2-7 5.6-7Z`,
    '. M8.2 8.6C8.6 6 10 4.4 12 4.4s3.4 1.6 3.8 4.2c-2.4.8-5.2.8-7.6 0Z',
    '- M12 9v11.4M9.2 13v.1M14.8 13v.1',
  ],
  butterfly: [
    `${LILAC} M12 11.2C10.6 6.4 6.6 3.6 4 5c-2.2 1.4-1 6.2 3 7.6-2.6.8-3.2 4-1.4 5.6 2 1.6 5.2-.6 6.4-4.8 1.2 4.2 4.4 6.4 6.4 4.8 1.8-1.6 1.2-4.8-1.4-5.6 4-1.4 5.2-6.2 3-7.6-2.6-1.4-6.6 1.4-8 6.2Z`,
    '- M12 9.4v8.4M12 9.4l-1.8-3M12 9.4l1.8-3',
  ],
  flower: [
    '- M12 13v8M12 19c2.4 0 4-1 4.600-3',
    `${RED} ${o(12.0, 5.0, 2.7)}${o(15.4, 7.5, 2.7)}${o(14.1, 11.5, 2.7)}${o(9.9, 11.5, 2.7)}${o(8.6, 7.5, 2.7)}`,
    `~${RED} ${o(12.0, 5.0, 2.3)}${o(15.4, 7.5, 2.3)}${o(14.1, 11.5, 2.3)}${o(9.9, 11.5, 2.3)}${o(8.6, 7.5, 2.3)}`,
    `${GOLD} ${o(12, 8.6, 1.7)}`,
  ],
  sprout: [
    '- M12 20.6V11',
    `${LEAF} M12 12.6C7.4 13 4.4 10.4 4 5.8c4.8-.4 7.6 2 8 6.8Z`,
    `${LEAF} M12 14.6c0-4 2.4-6.2 7.4-6.2.2 4.2-2.6 6.4-7.4 6.2Z`,
    '- M7.4 20.6h9.2',
  ],
  shell: [
    `${CLAY} M12 20.4c-1.8 0-2.6-.6-3-1.6C5.2 17.4 3 14.6 3 11.4 3 7 7 4 12 4s9 3 9 7.4c0 3.2-2.2 6-6 7.4-.4 1-1.2 1.6-3 1.6Z`,
    '- M12 18V7.4M9.8 18 6.6 9.2M14.2 18l3.2-8.8',
  ],
  fossil: [`${CREAM} ${o(12, 12, 9)}`, '- M12.4 12.2c-.8-1.4 1.6-2.2 2.6-.6 1.2 2-.6 4.6-3.2 4.6-3 0-5-2.4-4.6-5.4.4-3 3-4.8 6-4.6'],
  gem: [`${SKY} M7.4 4.4h9.2L21 9.6 12 20.4 3 9.6Z`, '- M3 9.6h18M12 20.4 8.4 9.6l1.8-5.2M12 20.4l3.6-10.8-1.8-5.2'],
  hammer: [
    `${WOOD} M10.8 9.8h3v9.6a1.5 1.5 0 0 1-3 0Z`,
    `${GREY} M6.4 4.4h8.2c3 0 5 1.2 6 3.6-1.8-.6-3.4-.4-4.8.8v1.4H6.4a1.6 1.6 0 0 1-1.6-1.6V6a1.6 1.6 0 0 1 1.6-1.6Z`,
  ],
  pickaxe: [`${WOOD} M13.2 8.6l2.2 2.2L6.6 19.6a1.560 1.560 0 0 1-2.2-2.2Z`, `${GREY} M7.6 4.2c5.2-1.6 13.8 7 12.2 12.2C18 12 12 6 7.6 4.2Z`],
  scissors: [`${RED} ${o(6.4, 17.4, 2.8)}`, `${RED} ${o(17.6, 17.4, 2.8)}`, '- M8 15 16.4 3.6M16 15 7.6 3.6'],
  thread: [`${LILAC} M7 7h10v10H7Z`, `${WOOD} ${b(5, 3.4, 14, 3.6, 1.4)}`, `${WOOD} ${b(5, 17, 14, 3.6, 1.4)}`, '- M7 10.4l10-1.6M7 14l10-1.6'],
  brush: [
    `${WOOD} M18.8 3.2c1.6.8 2 2 1.2 3.4l-6.4 8-3.4-2.8 6.4-8a2 2 0 0 1 2.2-.6Z`,
    `${TEAL} M10.2 11.8l3.4 2.8c.4 3.6-3.2 6.4-9.8 5.8 2-1.4 1.8-3 2.2-5 .4-2.2 2-3.6 4.2-3.6Z`,
  ],
  pot: [
    '- M9 6.2c-1-1.2 1-1.8 0-3.2M14 6.2c-1-1.2 1-1.8 0-3.2',
    `${GREY} M4.4 11h15.2v5.4a4 4 0 0 1-4 4H8.4a4 4 0 0 1-4-4Z`,
    `${RED} ${b(3.4, 8.2, 17.2, 3.2, 1.6)}`,
    '- M4.4 14H2.6M19.6 14h1.8',
  ],
  plate: [
    `${CREAM} ${o(12, 12.6, 5.8)}`,
    `- ${o(12, 12.6, 2.6)}`,
    '- M3 4.4v3.4a1.4 1.4 0 0 0 2.8 0V4.4M4.4 9.2v11M20.4 4.4c-1.6 1-2.2 3.4-2.2 7.4h2.2M20.4 4.4v15.8',
  ],
  apple: [
    `${RED} M12 8c-3.4-2-8 .2-8 5.2 0 4 2.8 7.6 5.4 7.6 1 0 1.6-.6 2.6-.6s1.6.6 2.6.6c2.6 0 5.4-3.6 5.4-7.6 0-5-4.6-7.2-8-5.2Z`,
    '- M12 8c0-1.8-.4-3-1.4-4',
    `${LEAF} M12.4 5.8c.4-2 2-3 4.4-2.8-.4 2-2 3-4.4 2.8Z`,
  ],
  carrot: [
    `${CLAY} M14.6 7.4c2.4 1 3 3.4 1.6 5.2-2.8 3.2-7.2 6.2-12.2 8 1.4-5.2 4-9.8 7-12.6 1-1 2.4-1.2 3.6-.6Z`,
    `${LEAF} M15 8.6c-.6-3 .4-4.8 2.4-5.6.8 1 1 2 .6 3.2 1.2-.4 2.2-.2 3 .8-.8 1.8-2.8 2.6-6 1.6Z`,
  ],
  sun: [`${GOLD} ${o(12, 12, 4.6)}`, '- M12 2.8v1.8M12 19.4v1.8M2.8 12h1.8M19.4 12h1.8M5.5 5.5l1.3 1.3M17.2 17.2l1.3 1.3M18.5 5.5l-1.3 1.3M6.8 17.2l-1.3 1.3'],
  cloud: [`${GREY} ${CLOUD}`],
  sunCloud: [
    `${GOLD} ${o(8.6, 8.4, 3.8)}`,
    '- M8.6 1.8v.6M2 8.4h.6M3.8 3.6l.5.5M13.4 3.6l-.5.5',
    `${CREAM} M9.4 19.6a3.7 3.7 0 0 1-.4-7.3 4.9 4.9 0 0 1 9.4-.6 4 4 0 0 1-.4 7.9Z`,
  ],
  rain: [`${GREY} ${HIGH_CLOUD}`, '- M8 17.6l-1 2.8M12.4 17.6l-1 2.8M16.8 17.6l-1 2.8'],
  storm: [`${GREY} ${HIGH_CLOUD}`, `${GOLD} M13.6 11.4 8.4 17.6h3.2l-1.4 4.4 5.4-6.6h-3.4Z`],
  fog: [`${GREY} ${HIGH_CLOUD}`, '- M5 17.8h9M17.2 17.8H19M8 21h9'],
  snow: [
    '- M12 2.8v18.4M4 7.4l16 9.2M20 7.4 4 16.6M12 6.2 9.8 4.2M12 6.2l2.2-2M12 17.8l-2.2 2M12 17.8l2.2 2M6.9 9l-.6-2.9M6.9 9 4 10M17.1 15l.6 2.9M17.1 15l2.9-1M17.1 9l.6-2.9M17.1 9l2.9 1M6.9 15l-.6 2.9M6.9 15 4 14',
  ],
  moon: [`${GOLD} M19.8 14.6A8.4 8.4 0 0 1 9.4 4.2a8.4 8.4 0 1 0 10.4 10.4Z`],
  spark: [
    `${GOLD} M10.4 4.4c.8 4.6 2.6 6.4 7.2 7.2-4.6.8-6.4 2.6-7.2 7.2-.8-4.6-2.6-6.4-7.2-7.2 4.6-.8 6.4-2.6 7.2-7.2Z`,
    '- M18.6 3v3.6M16.8 4.8h3.6M19 17v3M17.5 18.5h3',
  ],
  camera: [
    `${GREY} M8.6 6l1-1.8a1.8 1.8 0 0 1 1.6-.8h1.6a1.8 1.8 0 0 1 1.6.8l1 1.8h2.8a3 3 0 0 1 3 3v7.6a3 3 0 0 1-3 3H5.8a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3Z`,
    `${SKY} ${o(12, 12.6, 3.8)}`,
  ],
  music: ['- M9 17V5.6l10.4-2V15', `${LILAC} ${o(6.6, 17.4, 2.6)}`, `${LILAC} ${o(17, 15.4, 2.6)}`],
  gamepad: [
    `${GREY} M7.6 6.4h8.8c3 0 4.8 3.6 5 8.2.2 3.4-2.8 4.2-4.6 1.8l-1-1.4H8.2l-1 1.4c-1.8 2.4-4.8 1.6-4.6-1.8.2-4.6 2-8.2 5-8.2Z`,
    '- M8.4 9.2v3.2M6.8 10.8H10M15.2 12.2v.1M17 9.8v.1',
  ],
  bottle: [
    `${TEAL} M9.8 7.6h4.4c0 2.4 3 3.4 3 6.8v4a2.6 2.6 0 0 1-2.6 2.6H9.4a2.6 2.6 0 0 1-2.6-2.6v-4c0-3.4 3-4.4 3-6.8Z`,
    `${WOOD} ${b(9.6, 3, 4.8, 4.6, 1.2)}`,
    `~${CREAM} M9.2 14.2h5.6v3.6H9.2Z`,
  ],
  balloon: [
    `${RED} M12 2.8c3.8 0 6.4 2.8 6.4 6.4 0 3.8-3.2 7-6.4 7s-6.4-3.2-6.4-7c0-3.6 2.6-6.4 6.4-6.4Z`,
    '- M12 16.2c-1.4 1.8 1.4 2.8 0 5M9 9c0-1.6.8-2.6 2-3',
  ],
  lantern: [
    '- M9 5.4a3 3 0 0 1 6 0',
    `${RED} M12 7c4.4 0 7 2.2 7 5.6S16.4 18.2 12 18.2s-7-2.2-7-5.6S7.6 7 12 7Z`,
    `${GOLD} M8.8 5.2h6.4v2.2H8.8ZM8.8 17.8h6.4V20H8.8Z`,
    '- M12 7.6v10M8.8 8.4c-1 2.8-1 5.6 0 8.4M15.2 8.4c1 2.8 1 5.6 0 8.4',
  ],
  candle: [`${GOLD} M12 2.8c2.2 2.4 3 3.8 3 5.2a3 3 0 0 1-6 0c0-1.4.8-2.8 3-5.2Z`, `${CREAM} ${b(8.4, 12.4, 7.2, 8.2, 1.6)}`, '- M12 11v1.4M5.4 20.6h13.2'],
  chair: [
    `${CLAY} M7 11V6.6a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3V11Z`,
    `${CLAY} M4.6 9.6A2.2 2.2 0 0 1 7 11.8V14h10v-2.2a2.2 2.2 0 1 1 4 1.2v3.6a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 16.6V13a2.2 2.2 0 0 1 1.6-3.4Z`,
    '- M6 18.4v2.2M18 18.4v2.2',
  ],
  dice: [`${CREAM} ${b(3.8, 3.8, 16.4, 16.4, 4.4)}`, '- M8.6 8.6v.1M15.4 15.4v.1M15.4 8.6v.1M8.6 15.4v.1M12 12v.1'],
  crane: ['- M8 20.4V6.4M8 6.4h11.4M8 6.4 4.4 8.8M8 3.4l11.4 3M17 6.4v4.2', `${GOLD} M4.8 20.4v-3h6.4v3Z`, `${WOOD} ${b(14.4, 10.6, 5.2, 4.4, 1)}`],
  medal: [`${SKY} M8.2 3h7.6l-1.6 6.6H9.8Z`, `${GOLD} ${o(12, 14.8, 5.8)}`, '- M12 12.6v4.2'],
  ...MORE_ICONS,
  ...FEELINGS,
} satisfies Record<string, readonly string[]>

export type IconName = keyof typeof ICONS

/** Is this the name of one of the game's own pictures (else it is an emoji, a word or an address)? */
export const isIconName = (value: string): value is IconName => Object.hasOwn(ICONS, value)

/** The pictures drawn instead of these emoji wherever a text or an entry of a registry still has them. */
// prettier-ignore
const EMOJI: Record<string, IconName> = {
  ...FEELING_EMOJI,
  '🪙': 'coin', '💠': 'leaf', '✓': 'check', '✅': 'check', '✔': 'check', '✕': 'cross', '♥': 'heart', '❤': 'heart', '💛': 'heart', '💕': 'heart', '♡': 'heartEmpty', '★': 'star', '⭐': 'star', '🌠': 'star', '☆': 'starEmpty',
  '←': 'left', '→': 'right', '↑': 'up', '↓': 'down', '↺': 'turnLeft', '↻': 'turnRight', '🔁': 'turnRight', '🏛': 'museum', '📜': 'scroll', '📖': 'book', '🏝': 'island', '🎁': 'gift', '🏗': 'crane', '🏠': 'house', '🏡': 'house', '✉': 'letter', '📭': 'letter', '🗼': 'lighthouse',
  '🍾': 'bottle', '✨': 'spark', '✦': 'spark', '📌': 'pin', '📍': 'pin', '✿': 'flower', '🌷': 'flower', '🌸': 'flower', '📋': 'board', '🪧': 'board', '📸': 'camera', '📷': 'camera', '🎈': 'balloon', '🏮': 'lantern', '🍽': 'plate', '🧺': 'basket', '⚠': 'warning', '🛍': 'bag', '🎒': 'bag', '🧳': 'bag', '🛒': 'shop',
  '🚪': 'door', '🔨': 'hammer', '⛏': 'pickaxe', '☀': 'sun', '☁': 'cloud', '⛅': 'sunCloud', '🌤': 'sunCloud', '🌧': 'rain', '🌦': 'rain', '⛈': 'storm', '🌩': 'storm', '🌫': 'fog', '❄': 'snow', '🌨': 'snow', '🌙': 'moon', '⛵': 'boat', '🛶': 'boat', '🛋': 'chair', '🪑': 'chair', '🍳': 'pot', '🍲': 'pot', '🧭': 'compass', '🗺': 'map',
  '🐟': 'fish', '🎣': 'fish', '🦋': 'butterfly', '🐛': 'bug', '🐞': 'bug', '🦴': 'fossil', '💎': 'gem', '🐚': 'shell', '🎮': 'gamepad', '🎨': 'brush', '📦': 'box', '✏': 'pencil', '📝': 'pencil', '🍎': 'apple', '🥕': 'carrot', '🚩': 'flag', '🌿': 'sprout', '🌱': 'sprout', '🍃': 'leaf', '🕯': 'candle', '⛺': 'tent', '📅': 'calendar',
  '⚓': 'anchor', '🔔': 'bell', '🔕': 'bellOff', '💡': 'bulb', '💬': 'speech', '🎲': 'dice', '✂': 'scissors', '🧵': 'thread', '🏅': 'medal', '🏆': 'medal', '⏰': 'clock', '🕐': 'clock', '👥': 'people', '🔒': 'lock', '⚙': 'gear', '🎵': 'music', '🎶': 'music', '🔍': 'search', '🔎': 'search',
  ...MORE_EMOJI,
  '💌': 'letter', '🤝': 'people', '📄': 'scroll', '🐻': 'me', '🦡': 'people',
}

/** The game's own picture for the value of an `icon` field: a name of ours, or an emoji we have drawn. */
export function iconFor(value: string): IconName | undefined {
  if (isIconName(value)) return value
  const emoji = value.replace(/\ufe0f/g, '')
  return Object.hasOwn(EMOJI, emoji) ? EMOJI[emoji] : undefined
}

const EMOJI_IN_TEXT = new RegExp(
  `(${Object.keys(EMOJI)
    .filter((e) => !/[←→↑↓]/.test(e))
    .join('|')})\\ufe0f?`,
  'u',
)

/** A text cut into words and the pictures between them (one piece, when there are none). */
export function iconsIn(text: string): Array<string | { icon: IconName }> {
  const pieces = text.split(EMOJI_IN_TEXT)
  return pieces.length < 2 ? [text] : pieces.map((p, i) => (i % 2 ? { icon: EMOJI[p]! } : p)).filter((p) => p !== '')
}

/** How wide the line is, of 24. */
export const ICON_LINE = 1.9

/** A part of a picture, read: its fill (`ink` — the colour of the words), whether a line goes round it, its path. */
export function readPart(part: string): { fill: string | null; line: boolean; d: string } {
  const at = part.indexOf(' ')
  const how = part.slice(0, at)
  return { fill: how === '-' ? null : how === '.' ? 'ink' : how.replace('~', ''), line: how === '-' || how.startsWith('#'), d: part.slice(at + 1) }
}

/** Draws a picture on a canvas, `size` pixels wide, its middle at `x`, `y`. */
export function drawIcon(g: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number, ink: string): void {
  g.save()
  g.translate(x - size / 2, y - size / 2)
  g.scale(size / 24, size / 24)
  g.lineWidth = ICON_LINE
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = ink
  for (const part of ICONS[name]) {
    const { fill, line, d } = readPart(part)
    const path = new Path2D(d)
    if (fill) {
      g.fillStyle = fill === 'ink' ? ink : fill
      // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- a canvas, not an array
      g.fill(path)
    }
    if (line) g.stroke(path)
  }
  g.restore()
}
