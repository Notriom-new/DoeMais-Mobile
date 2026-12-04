// Gera as ilustrações de exemplo dos itens (estoque de demonstração) e as imagens
// padrão de cada categoria, usadas quando o item não tem foto.
// Uso: npm run illustrations   (gera os PNGs em assets/items/)
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const out = process.argv[2] || path.join(__dirname, '..', 'assets', 'items');
fs.mkdirSync(out, { recursive: true });

// Quadro 256x256: fundo suave arredondado + desenho plano, sem textos (independe de fontes).
const frame = (bg, body) => `
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="56" fill="${bg}"/>
  <ellipse cx="128" cy="222" rx="70" ry="10" fill="#0F172A" opacity="0.08"/>
  ${body}
</svg>`;

const ART = {
  // ---------------- itens de exemplo ----------------
  arroz: frame('#FEF3C7', `
    <path d="M96 58 L160 58 L152 84 L104 84 Z" fill="#FDE68A"/>
    <path d="M100 46 Q128 30 156 46 L160 58 L96 58 Z" fill="#FEF9C3"/>
    <rect x="98" y="80" width="60" height="10" rx="5" fill="#B45309"/>
    <path d="M82 92 Q70 140 76 196 Q78 214 96 216 L160 216 Q178 214 180 196 Q186 140 174 92 Z" fill="#FFFBEB" stroke="#F59E0B" stroke-width="4"/>
    <rect x="92" y="122" width="72" height="62" rx="12" fill="#10B981"/>
    <g fill="#FFFFFF">
      <ellipse cx="112" cy="142" rx="5" ry="9" transform="rotate(-30 112 142)"/>
      <ellipse cx="128" cy="138" rx="5" ry="9"/>
      <ellipse cx="144" cy="142" rx="5" ry="9" transform="rotate(30 144 142)"/>
      <ellipse cx="118" cy="162" rx="5" ry="9" transform="rotate(-15 118 162)"/>
      <ellipse cx="138" cy="162" rx="5" ry="9" transform="rotate(15 138 162)"/>
    </g>
    <rect x="108" y="196" width="40" height="8" rx="4" fill="#FCD34D"/>`),

  leite: frame('#DBEAFE', `
    <path d="M92 80 L128 52 L164 80 Z" fill="#E5E7EB"/>
    <path d="M164 80 L128 52 L146 44 L182 72 Z" fill="#CBD5E1"/>
    <rect x="114" y="40" width="20" height="14" rx="3" fill="#2563EB"/>
    <rect x="92" y="80" width="72" height="136" rx="6" fill="#FFFFFF"/>
    <path d="M164 80 L182 72 L182 206 L164 216 Z" fill="#E2E8F0"/>
    <path d="M92 132 Q110 120 128 132 T164 132 L164 216 L92 216 Z" fill="#3B82F6"/>
    <path d="M164 132 L182 124 L182 206 L164 216 Z" fill="#2563EB"/>
    <path d="M128 150 C 118 166, 114 174, 114 182 a14 14 0 0 0 28 0 C 142 174, 138 166, 128 150 Z" fill="#FFFFFF"/>`),

  sabonete: frame('#CCFBF1', `
    <circle cx="80" cy="76" r="16" fill="none" stroke="#5EEAD4" stroke-width="5"/>
    <circle cx="176" cy="64" r="10" fill="none" stroke="#5EEAD4" stroke-width="5"/>
    <circle cx="196" cy="104" r="7" fill="none" stroke="#99F6E4" stroke-width="4"/>
    <g transform="rotate(-10 128 150)">
      <rect x="62" y="112" width="132" height="84" rx="34" fill="#14B8A6"/>
      <rect x="62" y="104" width="132" height="80" rx="34" fill="#5EEAD4"/>
      <rect x="84" y="122" width="88" height="44" rx="22" fill="#99F6E4"/>
      <rect x="98" y="136" width="44" height="8" rx="4" fill="#FFFFFF" opacity="0.9"/>
    </g>`),

  cobertor: frame('#EDE9FE', `
    <rect x="56" y="150" width="144" height="56" rx="16" fill="#7C3AED"/>
    <rect x="56" y="150" width="144" height="14" rx="7" fill="#6D28D9"/>
    <rect x="64" y="104" width="128" height="54" rx="16" fill="#A78BFA"/>
    <g fill="#C4B5FD"><rect x="88" y="104" width="12" height="54"/><rect x="124" y="104" width="12" height="54"/><rect x="160" y="104" width="12" height="54"/></g>
    <rect x="72" y="60" width="112" height="50" rx="16" fill="#DDD6FE"/>
    <g fill="#EDE9FE"><rect x="94" y="60" width="10" height="50"/><rect x="124" y="60" width="10" height="50"/><rect x="154" y="60" width="10" height="50"/></g>
    <g fill="#FFFFFF" opacity="0.8"><rect x="64" y="176" width="128" height="6" rx="3"/></g>`),

  socorros: frame('#FEE2E2', `
    <path d="M100 74 Q100 54 120 54 L136 54 Q156 54 156 74" fill="none" stroke="#991B1B" stroke-width="12" stroke-linecap="round"/>
    <rect x="52" y="76" width="152" height="132" rx="24" fill="#EF4444"/>
    <rect x="52" y="76" width="152" height="26" rx="13" fill="#DC2626"/>
    <rect x="114" y="112" width="28" height="80" rx="8" fill="#FFFFFF"/>
    <rect x="88" y="138" width="80" height="28" rx="8" fill="#FFFFFF"/>`),

  // ---------------- padrão por categoria ----------------
  alimentos: frame('#D1FAE5', `
    <path d="M128 82 Q132 56 156 48" fill="none" stroke="#065F46" stroke-width="8" stroke-linecap="round"/>
    <path d="M134 70 Q160 52 178 70 Q156 86 134 70 Z" fill="#10B981"/>
    <path d="M128 92 C 104 70, 58 80, 62 132 C 66 182, 98 214, 128 200 C 158 214, 190 182, 194 132 C 198 80, 152 70, 128 92 Z" fill="#EF4444"/>
    <path d="M90 110 Q80 130 88 152" fill="none" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" opacity="0.6"/>`),

  higiene: frame('#E0F2FE', `
    <rect x="112" y="42" width="32" height="26" rx="6" fill="#0284C7"/>
    <rect x="140" y="50" width="34" height="10" rx="5" fill="#0284C7"/>
    <rect x="116" y="66" width="24" height="18" fill="#0EA5E9"/>
    <rect x="84" y="82" width="88" height="130" rx="26" fill="#38BDF8"/>
    <rect x="100" y="120" width="56" height="56" rx="14" fill="#FFFFFF"/>
    <circle cx="128" cy="148" r="12" fill="#7DD3FC"/>
    <rect x="96" y="96" width="10" height="96" rx="5" fill="#FFFFFF" opacity="0.35"/>`),

  vestuario: frame('#F3E8FF', `
    <path d="M100 56 Q128 78 156 56 L204 82 L186 124 L166 114 L166 212 L90 212 L90 114 L70 124 L52 82 Z" fill="#A855F7"/>
    <path d="M100 56 Q128 78 156 56 Q146 90 128 90 Q110 90 100 56 Z" fill="#7E22CE"/>
    <rect x="90" y="186" width="76" height="12" fill="#C084FC"/>`),

  medicamentos: frame('#FCE7F3', `
    <g transform="rotate(-35 128 132)">
      <rect x="72" y="104" width="112" height="56" rx="28" fill="#FFFFFF"/>
      <path d="M128 104 L156 104 A28 28 0 0 1 156 160 L128 160 Z" fill="#EC4899"/>
      <rect x="86" y="114" width="30" height="8" rx="4" fill="#FBCFE8"/>
    </g>
    <circle cx="178" cy="182" r="20" fill="#F9A8D4"/>
    <rect x="166" y="179" width="24" height="6" rx="3" fill="#FFFFFF"/>`),
};

for (const [name, svg] of Object.entries(ART)) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 256 } }).render().asPng();
  fs.writeFileSync(path.join(out, `${name}.png`), png);
  console.log(`${name}.png`);
}
