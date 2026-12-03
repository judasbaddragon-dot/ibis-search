// Gera os PNGs do ícone a partir de icons/ibis.svg.
// Precisa de um conversor de SVG instalado: rsvg-convert (librsvg) ou o
// pacote Python "cairosvg". Uso: npm run icons
import { execFileSync } from 'node:child_process';
const sizes = [16, 32, 48, 96, 128];
for (const s of sizes) {
  const out = `icons/ibis-${s}.png`;
  try {
    execFileSync('rsvg-convert', ['-w', String(s), '-h', String(s), 'icons/ibis.svg', '-o', out]);
  } catch {
    execFileSync(process.env.PYTHON || 'python3', ['-c',
      `import cairosvg; cairosvg.svg2png(url='icons/ibis.svg', write_to='${out}', output_width=${s}, output_height=${s})`]);
  }
  console.log('ok', out);
}
