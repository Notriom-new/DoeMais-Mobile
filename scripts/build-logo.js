// Gera o logo do DoeMais (SVG) e os PNGs do app.
// Uso: npm run logo   (gera os PNGs em assets/ a partir deste desenho)
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const out = process.argv[2];
if (!out) throw new Error('informe a pasta de destino');

// ---------------------------------------------------------------------------
// Marca: coração (amor/doação) entrando numa caixa aberta (estoque),
// com um "+" (Mais) no coração. Desenhada num quadro de 1024x1024.
// ---------------------------------------------------------------------------
const HEART =
  'M50 90 C 22 70, 4 52, 4 32 C 4 17, 15 6, 29 6 C 39 6, 46 12, 50 20 ' +
  'C 54 12, 61 6, 71 6 C 85 6, 96 17, 96 32 C 96 52, 78 70, 50 90 Z';

const mark = ({ heart = "#FBBF24", heartShade = "#F59E0B", box = "#FFFFFF", flap = "#D1FAE5", badge = "#FFFFFF", plus = "#059669" } = {}) => `
  <!-- abas da caixa (atrás do coração) -->
  <path d="M262 506 L512 506 L432 404 L176 440 Z" fill="${flap}"/>
  <path d="M762 506 L512 506 L592 404 L848 440 Z" fill="${flap}"/>
  <!-- coração entrando na caixa -->
  <g transform="translate(332 196) scale(3.6)">
    <path d="${HEART}" fill="${heart}"/>
    <path d="M50 90 C 22 70, 4 52, 4 32 C 4 26, 6 20, 9 16 C 12 44, 30 64, 50 78 Z" fill="${heartShade}" opacity="0.55"/>
  </g>
  <!-- frente da caixa -->
  <path d="M262 500 H762 V772 Q762 820 714 820 H310 Q262 820 262 772 Z" fill="${box}"/>
  <path d="M262 500 H762 V540 H262 Z" fill="${flap}" opacity="0.6"/>
  <!-- selo "+" (Mais) -->
  <circle cx="706" cy="262" r="78" fill="${badge}"/>
  <rect x="690" y="214" width="32" height="96" rx="16" fill="${plus}"/>
  <rect x="658" y="246" width="96" height="32" rx="16" fill="${plus}"/>
`;

const gradient = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#34D399"/>
      <stop offset="0.55" stop-color="#10B981"/>
      <stop offset="1" stop-color="#047857"/>
    </linearGradient>
  </defs>`;

const svg = (body, size = 1024) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`;

// Marca dentro de um "squircle" com cantos transparentes (uso no app e web).
const rounded = svg(`${gradient}<rect width="1024" height="1024" rx="232" fill="url(#bg)"/>${mark()}`);
// Ícone iOS/Android legado: quadrado cheio (o sistema aplica a máscara).
const fullBleed = svg(`${gradient}<rect width="1024" height="1024" fill="url(#bg)"/>${mark()}`);
// Android adaptive icon: só o desenho, reduzido para caber na zona segura (66%).
const adaptiveFg = svg(`<g transform="translate(512 512) scale(0.8) translate(-512 -512)">${mark()}</g>`);
// Splash: squircle pequeno centralizado em fundo transparente.
const splash = svg(
  `${gradient}<g transform="translate(512 512) scale(0.42) translate(-512 -512)">` +
    `<rect width="1024" height="1024" rx="232" fill="url(#bg)"/>${mark()}</g>`
);
// Versão monocromática (notificações / uso sobre fundos coloridos).
const mono = svg(mark({ heart: '#FFFFFF', box: '#FFFFFF', flap: 'rgba(255,255,255,0.7)', plus: '#10B981' }));

const render = (svgText, size, file) => {
  const png = new Resvg(svgText, { fitTo: { mode: 'width', value: size } }).render().asPng();
  fs.writeFileSync(path.join(out, file), png);
  console.log(`${file} ${size}x${size} (${(png.length / 1024).toFixed(0)} KB)`);
};

fs.writeFileSync(path.join(out, 'logo.svg'), rounded);
fs.writeFileSync(path.join(out, 'logo-mono.svg'), mono);
render(fullBleed, 1024, 'icon.png');
render(adaptiveFg, 1024, 'adaptive-icon.png');
render(splash, 1024, 'splash.png');
render(rounded, 48, 'favicon.png');
render(rounded, 512, 'logo-mark.png');

