// Kinetic: sport patterns and icons, drawn on canvas at runtime.
// The style references "pattern-*" and "sport-*" images; this module provides them,
// so the style needs no sprite file. One grid for every icon: a coloured disc with a
// white 24-unit glyph, rendered at 2x.

const PR = 2;

function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * PR);
    c.height = Math.round(h * PR);
    const g = c.getContext('2d');
    g.scale(PR, PR);
    return { c, g };
}

function toImage({ c, g }) {
    const px = g.getImageData(0, 0, c.width, c.height);
    return { width: px.width, height: px.height, data: new Uint8Array(px.data.buffer) };
}

// ── Patterns ──
const PATTERNS = {
    // Mown-grass stripes over the pitch fill: every other band slightly lighter
    'pattern-mown': () => {
        const t = canvas(16, 16);
        t.g.fillStyle = 'rgba(255,255,255,0.16)';
        t.g.fillRect(0, 0, 8, 16);
        return t;
    },
    // Running-track lanes: thin white lines
    'pattern-lanes': () => {
        const t = canvas(6, 6);
        t.g.strokeStyle = 'rgba(255,255,255,0.65)';
        t.g.lineWidth = 0.6;
        t.g.beginPath(); t.g.moveTo(0, 3); t.g.lineTo(6, 3); t.g.stroke();
        return t;
    },
};

// ── Icons: colour + glyph (SVG path data on a 24-unit grid, stroked in white) ──
const ICONS = {
    'sport-ball':    { color: '#3f9b3a', path: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8.6l3.2 2.3-1.2 3.8h-4l-1.2-3.8zM12 4v4.6M15.2 10.9l4.3-1.3M14 14.7l2.6 3.7M10 14.7l-2.6 3.7M8.8 10.9L4.5 9.6' },
    'sport-stadium': { color: '#4a4f57', path: 'M3 12c0-2.8 4-5 9-5s9 2.2 9 5-4 5-9 5-9-2.2-9-5zM7.5 12c0-1.2 2-2.2 4.5-2.2s4.5 1 4.5 2.2-2 2.2-4.5 2.2-4.5-1-4.5-2.2z' },
    'sport-run':     { color: '#d9693f', path: 'M14.6 3.6a1.7 1.7 0 1 0 .01 0M8.5 20.5l3.3-5.3 2.7 2.2v3.6M11.8 15.2l1.6-5.8 2.4 2.6h3.2M13.4 9.4l-4-.4-2.4 3' },
    'sport-swim':    { color: '#1f9bd1', path: 'M3 15.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0M3 19.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0M16 6.2a1.7 1.7 0 1 0 .01 0M6 12.5l4.2-4.2 3.2 2.6 2.1-1.6' },
    'sport-gym':     { color: '#7b3fe4', path: 'M4 9.5v5M7.2 7v10M16.8 7v10M20 9.5v5M7.2 12h9.6' },
    'sport-skate':   { color: '#3a86c8', path: 'M7 4v10h7c2.5 0 4 1.2 4 3H7zM5 20.5h14' },
    'sport-golf':    { color: '#2e7d4f', path: 'M9.5 20V4l8 3.4-8 3.4M6.5 20h7' },
    'sport-centre':  { color: '#5c6bc0', path: 'M4 20V9.5L12 4l8 5.5V20M12 10a1.6 1.6 0 1 0 .01 0M9 20l3-5.2 3 5.2' },
    'sport-bike':    { color: '#2563d9', path: 'M5.5 13.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M18.5 13.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M5.5 17l4-7h6.5l2.5 7M9.5 10l3.5 7l3-7M13 6.5h2.5' },
};

function drawIcon(def) {
    const size = 20;
    const t = canvas(size, size);
    const g = t.g;
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 1.2, 0, Math.PI * 2);
    g.fillStyle = def.color; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = '#ffffff'; g.stroke();
    const k = (size - 7) / 24;
    g.translate(3.5, 3.5); g.scale(k, k);
    g.strokeStyle = '#ffffff'; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
    g.stroke(new Path2D(def.path));
    return t;
}

function addSymbol(map, id) {
    if (map.hasImage(id)) return;
    if (PATTERNS[id]) map.addImage(id, toImage(PATTERNS[id]()), { pixelRatio: PR });
    else if (ICONS[id]) map.addImage(id, toImage(drawIcon(ICONS[id])), { pixelRatio: PR });
}

export function registerSymbols(map) {
    const all = [...Object.keys(PATTERNS), ...Object.keys(ICONS)];
    map.on('style.load', () => all.forEach(id => addSymbol(map, id)));
    map.on('styleimagemissing', (e) => addSymbol(map, e.id));
}

export function iconDataUrl(id) {
    return ICONS[id] ? drawIcon(ICONS[id]).c.toDataURL() : null;
}

export function patternDataUrl(id) {
    return PATTERNS[id] ? PATTERNS[id]().c.toDataURL() : null;
}
