import { finish } from '../plants/finish.ts'
import { paint, type Picture } from './paints.ts'

addEventListener('message', ({ data }: MessageEvent<Picture>) => {
  const pixels = finish(paint(data))
  postMessage(pixels, { transfer: pixels.map((p) => p.data.buffer) })
})
