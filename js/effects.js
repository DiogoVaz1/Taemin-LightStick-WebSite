// ============================================================
// Effects / presets
// IDs 0x00–0x1B (28 cores) - confirmar do log ADB
// ============================================================
const EFFECT_COUNT = 28;
const EFFECTS = [
  { id: 0x00, name: 'Branco',        color: 'rgb(255, 255, 255)' },
  { id: 0x01, name: 'Vermelho',      color: 'rgb(253, 0, 0)'     },
  { id: 0x02, name: 'Laranja',       color: 'rgb(255, 100, 0)'   },
  // Modes 3/4/5 were mislabelled. Checked on a real V1 and V2 lightstick:
  // 3 shows yellow, 4 shows amber, 5 shows gold. Ids are unchanged, so saved
  // lightshows still light the same colours; only the names/swatches changed.
  { id: 0x03, name: 'Amarelo',       color: 'rgb(255, 250, 0)'   },
  { id: 0x04, name: 'Âmbar',         color: 'rgb(255, 150, 0)'   },
  { id: 0x05, name: 'Amarelo Ouro',  color: 'rgb(254, 200, 0)'   },
  { id: 0x06, name: 'Lima Amarelo',  color: 'rgb(224, 254, 25)'  },
  { id: 0x07, name: 'Lima',          color: 'rgb(171, 255, 0)'   },
  { id: 0x08, name: 'Lima Verde',    color: 'rgb(30, 255, 0)'    },
  { id: 0x09, name: 'Verde Claro',   color: 'rgb(0, 255, 40)'    },
  { id: 0x0A, name: 'Verde',         color: 'rgb(0, 255, 0)'     },
  { id: 0x0B, name: 'Menta',         color: 'rgb(0, 255, 100)'   },
  { id: 0x0C, name: 'Verde Ciano',   color: 'rgb(0, 255, 200)'   },
  { id: 0x0D, name: 'Ciano',         color: 'rgb(0, 255, 255)'   },
  { id: 0x0E, name: 'Azul Céu',      color: 'rgb(0, 180, 255)'   },
  { id: 0x0F, name: 'Azul Claro',    color: 'rgb(0, 120, 255)'   },
  { id: 0x10, name: 'Azul',          color: 'rgb(0, 70, 255)'    },
  { id: 0x11, name: 'Azul Médio',    color: 'rgb(0, 30, 255)'    },
  { id: 0x12, name: 'Azul Puro',     color: 'rgb(0, 0, 255)'     },
  { id: 0x13, name: 'Azul Escuro',   color: 'rgb(0, 0, 235)'     },
  { id: 0x14, name: 'Azul Profundo', color: 'rgb(0, 0, 210)'     },
  { id: 0x15, name: 'Roxo',          color: 'rgb(120, 0, 255)'   },
  { id: 0x16, name: 'Roxo Médio',    color: 'rgb(160, 0, 255)'   },
  { id: 0x17, name: 'Violeta',       color: 'rgb(200, 0, 255)'   },
  { id: 0x18, name: 'Púrpura',       color: 'rgb(240, 0, 240)'   },
  { id: 0x19, name: 'Magenta',       color: 'rgb(255, 0, 180)'   },
  { id: 0x1A, name: 'Rosa Quente',   color: 'rgb(255, 0, 80)'    },
  { id: 0x1B, name: 'Rosa Intenso',  color: 'rgb(255, 0, 40)'    },
];

// The lightstick's mode numbers are not in rainbow order, so the pickers draw
// the colours in this order instead: white first, then around the colour wheel.
// Only for display. EFFECTS stays indexed by id (EFFECTS[id] is used everywhere).
const EFFECTS_BY_HUE = (() => {
  const hue = c => {
    const [r, g, b] = c.match(/\d+/g).map(Number);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (!d) return -1;                       // white sorts first
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  return [...EFFECTS].sort((a, b) => hue(a.color) - hue(b.color) || a.id - b.id);
})();

// Colour name in the current language (i18n keys color_0 … color_27).
// EFFECTS[id].name is the Portuguese fallback. Use this for anything shown.
function effectName(id) {
  const k = 'color_' + id;
  const v = typeof t === 'function' ? t(k) : null;
  return (v && v !== k) ? v : (EFFECTS[id] ? EFFECTS[id].name : '');
}
