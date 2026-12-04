// `node to_webp.mjs in.jpg out.webp [quality]` — compact WebP for web backdrops.
import sharp from 'sharp';
const [input, output, q = '80'] = process.argv.slice(2);
const info = await sharp(input).webp({ quality: Number(q), effort: 6, smartSubsample: true }).toFile(output);
console.log(`${output}: ${info.width}x${info.height} ${Math.round(info.size / 1024)} KB`);
