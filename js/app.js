import { registerSymbols, iconDataUrl, patternDataUrl } from './symbols.js?v=2026-11-26';

// Bump VERSION whenever the style or data change: it is added to every file URL so browsers
// (and GitHub Pages' cache) fetch the new files instead of serving old ones.
const VERSION = '2026-11-26';
const fresh = (path) => `${new URL(path, location.href).href}?v=${VERSION}`;

// MapTiler key, restricted to this site's domains in the MapTiler dashboard.
// The style file holds no key: it is appended to every MapTiler request here.
const MAPTILER_KEY = '1nONS0P2LmjFLK6MvU9z';

const SPORTS = {
    ride:     { label: 'Ride',     color: '#ff5a36' },
    run:      { label: 'Run',      color: '#7b3fe4' },
    hike:     { label: 'Hike',     color: '#d6336c' },
    football: { label: 'Football', color: '#e8a400' },
};

const REGIONS = {
    salzburg: { label: 'Salzburg', note: 'Jan to Jun 2025' },
    olomouc:  { label: 'Olomouc',  note: 'Sep 2025 to May 2026' },
};

const activitiesUrl = fresh('data/activities.geojson');

// Load the style and the activities together; the style's GeoJSON source gets an
// absolute URL so it resolves the same way on GitHub Pages and on localhost.
const [style, activities] = await Promise.all([
    fetch(fresh('styles/kinetic.json'), { cache: 'no-cache' }).then(r => r.json()),
    fetch(activitiesUrl, { cache: 'no-cache' }).then(r => r.json()),
]);
style.sources.activities.data = activitiesUrl;
style.sources['activity-paths'].data = fresh('data/activity_paths.geojson');

const map = new maplibregl.Map({
    container: 'map',
    style,
    center: [13.04, 47.8],
    zoom: 11,
    hash: true,
    attributionControl: { compact: true },
    transformRequest: (url) => {
        if (url.startsWith('https://api.maptiler.com/') && !/[?&]key=/.test(url)) {
            return { url: url + (url.includes('?') ? '&' : '?') + 'key=' + MAPTILER_KEY };
        }
    },
});

registerSymbols(map);

// isStyleLoaded() turns false whenever tiles are still loading (e.g. during a flight),
// so it can't tell us whether layers exist. This flag flips once, on the first 'load'.
let mapLoaded = false;
const whenLoaded = (fn) => (mapLoaded ? fn() : map.once('load', fn));
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

// ── 2D / 3D: terrain, extruded buildings and a tilted camera ──
let is3d = false;
const modeButtons = document.querySelectorAll('[data-mode]');

function set3d(on, { animate = true } = {}) {
    is3d = on;
    map.setTerrain(on ? { source: 'terrain', exaggeration: 1.4 } : null);
    map.setLayoutProperty('building-3d', 'visibility', on ? 'visible' : 'none');
    map.setLayoutProperty('building', 'visibility', on ? 'none' : 'visible');
    modeButtons.forEach(b => b.classList.toggle('on', (b.dataset.mode === '3d') === on));
    if (animate) map.easeTo({ pitch: on ? 60 : 0, bearing: on ? (map.getBearing() || -25) : 0, duration: 1000 });
}

modeButtons.forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.mode === '3d';
    whenLoaded(() => set3d(on));
}));
map.addControl(new maplibregl.ScaleControl({ maxWidth: 120 }), 'bottom-right');

// ── State: which region is shown and which sports are on ──
let region = 'salzburg';
const activeSports = new Set(Object.keys(SPORTS));

const inRegion = (f) => f.properties.region === region;
// Heatmap far away, lines up close: both follow the same chapter and sport filters
const ACTIVITY_LAYERS = [
    'activity-frequency',              // zoomed out: each path once, darker where routes repeat
    'activity-glow', 'activity-line',  // zoomed in: individual tracks
];

// Filters written in the style (if a layer has one) are kept,
// and the chapter + sport toggles are added on top of them.
const styleFilters = {};
style.layers.forEach(l => { if (ACTIVITY_LAYERS.includes(l.id)) styleFilters[l.id] = l.filter || null; });

function applyFilter() {
    if (!mapLoaded) return;   // the 'load' handler applies the current filter
    const dynamic = [
        ['==', ['get', 'region'], region],
        ['in', ['get', 'sport'], ['literal', [...activeSports]]],
    ];
    ACTIVITY_LAYERS.forEach(id => {
        const base = styleFilters[id];
        map.setFilter(id, ['all', ...(base ? [base] : []), ...dynamic]);
    });
}

function boundsOf(features) {
    const b = new maplibregl.LngLatBounds();
    features.forEach(f => f.geometry.coordinates.forEach(c => b.extend(c)));
    return b;
}

// ── Region switcher + stats ──
const regionEl = document.getElementById('regions');
Object.entries(REGIONS).forEach(([key, r]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.region = key;
    b.innerHTML = `<span>${r.label}</span><small>${r.note}</small>`;
    b.addEventListener('click', () => showRegion(key));
    regionEl.appendChild(b);
});

function showRegion(key, { animate = true, fit = true } = {}) {
    region = key;
    regionEl.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.region === key));
    const feats = activities.features.filter(inRegion);
    // Leave room for the panel: on the left on desktop, at the bottom on phones
    const wide = window.innerWidth > 640;
    const padding = wide ? { top: 40, bottom: 40, left: 360, right: 40 } : { top: 30, bottom: window.innerHeight * 0.5, left: 20, right: 20 };
    if (fit && feats.length) map.fitBounds(boundsOf(feats), { padding, pitch: is3d ? 60 : 0, bearing: is3d ? map.getBearing() : 0, duration: animate ? 1600 : 0 });
    renderStats();
    applyFilter();
}

function renderStats() {
    const feats = activities.features.filter(inRegion);
    const totals = {};
    feats.forEach(f => {
        const s = f.properties.sport;
        totals[s] = totals[s] || { n: 0, km: 0, m: 0 };
        totals[s].n += 1;
        totals[s].km += f.properties.distance_km;
        totals[s].m += f.properties.elevation_m;
    });
    const km = feats.reduce((a, f) => a + f.properties.distance_km, 0);
    document.getElementById('headline').innerHTML =
        `<b>${Math.round(km)}</b> km in <b>${feats.length}</b> activities`;

    const list = document.getElementById('sports');
    list.innerHTML = '';
    Object.entries(SPORTS).forEach(([key, s]) => {
        const t = totals[key];
        if (!t) return;
        const li = document.createElement('li');
        li.innerHTML = `
            <button type="button" class="sport ${activeSports.has(key) ? 'on' : ''}" style="--c:${s.color}" aria-pressed="${activeSports.has(key)}">
                <span class="dot"></span>
                <span class="name">${s.label}</span>
                <span class="num">${t.n}</span>
                <span class="km">${t.km.toFixed(0)} km</span>
            </button>`;
        li.querySelector('button').addEventListener('click', () => {
            if (activeSports.has(key)) activeSports.delete(key); else activeSports.add(key);
            renderStats();
            applyFilter();
        });
        list.appendChild(li);
    });
}

// ── Hover and popups (feature-state drives the highlight in the style) ──
let hoveredId = null;
const setHover = (id) => {
    if (hoveredId !== null) map.setFeatureState({ source: 'activities', id: hoveredId }, { hover: false });
    hoveredId = id;
    if (id !== null) map.setFeatureState({ source: 'activities', id }, { hover: true });
};

map.on('mousemove', 'activity-line', (e) => {
    map.getCanvas().style.cursor = 'pointer';
    setHover(e.features[0].id);
});
map.on('mouseleave', 'activity-line', () => {
    map.getCanvas().style.cursor = '';
    setHover(null);
});

const fmtDate = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`);
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

map.on('click', 'activity-line', (e) => {
    const p = e.features[0].properties;
    const s = SPORTS[p.sport] || { label: p.sport, color: '#555' };
    new maplibregl.Popup({ offset: 10, maxWidth: '260px' })
        .setLngLat(e.lngLat)
        .setHTML(`
            <div class="pop-sport" style="--c:${s.color}">${s.label}</div>
            <div class="pop-name">${escapeHtml(p.name)}</div>
            <div class="pop-date">${fmtDate(p.date)}</div>
            <div class="pop-stats">
                <div><b>${p.distance_km}</b><span>km</span></div>
                <div><b>${fmtTime(p.moving_min)}</b><span>moving</span></div>
                <div><b>${p.elevation_m}</b><span>m climb</span></div>
            </div>`)
        .addTo(map);
});

// ── Legend ──
const LEGEND = [
    { label: 'Zoomed out: one route in its sport colour, darker where routes repeat', wide: true, html: '<span class="sw-heat"></span>' },
    { label: 'Pitch',          html: `<span class="sw" style="background:#7cc46a url(${patternDataUrl('pattern-mown')});background-size:16px 16px"></span>` },
    { label: 'Running track',  html: `<span class="sw" style="background:#d9693f url(${patternDataUrl('pattern-lanes')});background-size:6px 6px"></span>` },
    { label: 'Swimming pool',  html: '<span class="sw" style="background:#3fb6e8"></span>' },
    { label: 'Cycleway',       html: '<svg class="sw-line" viewBox="0 0 28 14"><line x1="2" y1="7" x2="26" y2="7" stroke="#fff" stroke-width="5" stroke-linecap="round"/><line x1="2" y1="7" x2="26" y2="7" stroke="#2563d9" stroke-width="2.5" stroke-linecap="round"/></svg>' },
    { label: 'Sports centre',  icon: 'sport-centre' },
    { label: 'Gym',            icon: 'sport-gym' },
    { label: 'Pool',           icon: 'sport-swim' },
    { label: 'Pitch, stadium', icon: 'sport-ball' },
    { label: 'Bike shop',      icon: 'sport-bike' },
];
document.getElementById('legend').innerHTML = LEGEND.map(l =>
    `<li${l.wide ? ' class="wide"' : ''}>${l.html || `<img class="sw-icon" src="${iconDataUrl(l.icon)}" alt="">`}<span>${l.label}</span></li>`).join('');

// ── Panel collapse ──
const panel = document.getElementById('panel');
document.getElementById('panel-toggle').addEventListener('click', (e) => {
    const collapsed = panel.classList.toggle('collapsed');
    e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
});

map.on('load', () => {
    mapLoaded = true;
    applyFilter();
    // A shared link with a tilted view opens straight in 3D
    if (map.getPitch() > 5) set3d(true, { animate: false });
});

// Open on Salzburg; a shared link keeps its own view (the URL hash)
showRegion('salzburg', { animate: false, fit: !location.hash });
