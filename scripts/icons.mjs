import fs from 'node:fs/promises';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const svg = await fs.readFile('assets/app.svg');
const frames = await Promise.all([16, 24, 32, 48, 64, 128, 256].map(
  size => sharp(svg).resize(size, size).png().toBuffer()
));
await fs.writeFile('assets/app.ico', await pngToIco(frames));
