// Finish swatches cut from the same wood the model wears. node scripts/swatches.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { finish } from '../src/plants/pose.ts'
import { woodTexture } from '../src/scene/textures.ts'

const out = new URL('../src/assets/swatches/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
const PY = `
import sys
from PIL import Image
w, h, tint, path = int(sys.argv[1]), int(sys.argv[2]), [float(x) for x in sys.argv[3].split(',')], sys.argv[4]
im = Image.frombytes('RGBA', (w, h), sys.stdin.buffer.read()).convert('RGB')
# The same scale and direction as on the cabinet's base: two units each way (see boardUV).
strip = im.crop((0, 0, w, int(h * 0.272)))
im = Image.new('RGB', (w * 2, strip.height))
im.paste(strip, (0, 0)); im.paste(strip, (w, 0))
im = im.resize((400, 400), Image.LANCZOS).rotate(90)
im = Image.merge('RGB', [c.point(lambda v, t=t: int(v * t)) for c, t in zip(im.split(), tint)])
im.resize((200, 200), Image.LANCZOS).save(path, quality=82, method=6)
`
for (const [name, wood, tint] of [['oak', 'oak', '1,1,1'], ['walnut', 'walnut', '1,1,1'], ['black', 'oak', '0.24,0.3,0.42']]) {
  const { image } = finish(woodTexture(wood)).map
  execFileSync('python3', ['-c', PY, image.width, image.height, tint, `${out}${name}.webp`].map(String), { input: Buffer.from(image.data) })
}
