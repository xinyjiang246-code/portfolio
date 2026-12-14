import * as THREE from 'three';

const sources = [
  { host: 'https://de1.api.radio-browser.info', limit: 4500, timeout: 24000 },
  { host: 'https://nl1.api.radio-browser.info', limit: 1200, timeout: 14000 }
];
const catalogPath = '/json/stations/search?has_geo_info=true&hidebroken=true&order=clickcount&reverse=true&limit=';
const fallbackCatalog = './data/radio-catalog.json';
const cachePrefix = 'world3d.radio.';
const radians = Math.PI / 180;

function readLocal(key) {
  try { return JSON.parse(localStorage.getItem(cachePrefix + key) || 'null'); }
  catch { return null; }
}

function writeLocal(key, value) {
  try { localStorage.setItem(cachePrefix + key, JSON.stringify(value)); }
  catch { /* The active session remains usable when storage is disabled. */ }
}

function stationFrom(record) {
  if (record.geo_lat == null || record.geo_long == null || record.geo_lat === '' || record.geo_long === '') return null;
  const lat = Number(record.geo_lat), lon = Number(record.geo_long);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return null;
  if (!/^(MP3|AAC\+?)$/i.test(record.codec || '') || Number(record.hls) > 0) return null;
  let url;
  try { url = new URL(record.url_resolved || record.url); }
  catch { return null; }
  if (!['https:', 'http:'].includes(url.protocol) || /\.(m3u8?|pls)$/i.test(url.pathname) ||
      (location.protocol === 'https:' && url.protocol === 'http:')) return null;
  if (!record.stationuuid || !record.name?.trim()) return null;
  return { id: record.stationuuid, name: record.name.trim(), lat, lon, country: record.country || '', region: record.state?.trim().slice(0, 60) || '', url: url.href };
}

function distance(a, b) {
  const dLat = (a.lat - b.lat) * radians / 2;
  const dLon = (a.lon - b.lon) * radians / 2;
  const half = Math.sin(dLat) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLon) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, half)));
}

function locationLabel(point) {
  return [point.region && point.region !== point.country ? point.region : '', point.country, Math.abs(point.lat).toFixed(1) + '°' + (point.lat < 0 ? 'S' : 'N'),
    Math.abs(point.lon).toFixed(1) + '°' + (point.lon < 0 ? 'W' : 'E')].filter(Boolean).join(' · ');
}

function solarTime(lon) {
  const shifted = new Date(Date.now() + lon * 240000);
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(shifted);
}

function makePointLayer() {
  const geometry = new THREE.BufferGeometry();
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uScale: { value: Math.min(devicePixelRatio || 1, 2) }, uLight: { value: new THREE.Color('#a5edb6') } },
    vertexShader: `
      uniform float uScale;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * clamp(13.5 / -mv.z, 3.4, 10.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uLight;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = 1.0 - smoothstep(0.13, 0.27, d);
        float glow = (1.0 - smoothstep(0.10, 0.48, d)) * 0.33;
        gl_FragColor = vec4(uLight, min(0.92, core * 0.84 + glow));
      }
    `
  });
  const points = new THREE.Points(geometry, material);
  points.visible = false;
  points.frustumCulled = false;
  return points;
}

export function createRadio({ scene, camera, canvas, coordinates, flyTo, onMode }) {
  const $ = id => document.getElementById(id);
  const panel = $('radioPanel');
  const audio = new Audio();
  const points = makePointLayer();
  if (document.documentElement.dataset.palette === 'paper') points.material.uniforms.uLight.value.set('#238054');
  scene.add(points);

  const favorites = new Map((readLocal('favorites') || []).map(station => [station.id, station]));
  let history = readLocal('history') || [];
  const previousVolume = readLocal('volume');
  audio.volume = typeof previousVolume === 'number' && previousVolume >= 0 && previousVolume <= 1 ? previousVolume : 0.65;
  $('radioVolume').value = audio.volume;

  let stations = [], markers = [], nearby = [], target, playing, tab = 'nearby';
  let active = false, loading = false, loadError = false, usingFallback = false, playError = false, playTimeout;

  function setStations(list) {
    stations = [...new Map(list.map(station => [station.id, station])).values()];
    const cells = new Map();
    for (const station of stations) {
      const key = Math.round(station.lat * 3) + ',' + Math.round(station.lon * 3);
      if (!cells.has(key)) cells.set(key, station);
    }
    const positions = [];
    markers = [...cells.values()].map(station => {
      const point = coordinates(station.lat, station.lon, 1.004);
      positions.push(point.x, point.y, point.z);
      return { station, point };
    });
    points.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (target) selectArea(target, false);
  }

  async function load() {
    if (loading) return;
    let cached = readLocal('catalog');
    if (!Array.isArray(cached?.stations)) cached = null;
    if (cached?.saved > Date.now() - 6 * 3600000) {
      if (!stations.length) setStations(cached.stations);
      return;
    }

    loading = true;
    loadError = false;
    render();
    if (!stations.length) {
      if (cached?.stations.length) {
        usingFallback = true;
        setStations(cached.stations);
      } else {
        try {
          const response = await fetch(fallbackCatalog);
          if (!response.ok) throw new Error('Station snapshot is unavailable');
          const initial = (await response.json()).map(stationFrom).filter(Boolean);
          if (initial.length) {
            usingFallback = true;
            setStations(initial);
          }
        } catch { /* The live mirrors can still supply the catalog. */ }
      }
      render();
    }

    for (const { host, limit, timeout } of sources) {
      try {
        const response = await fetch(host + catalogPath + limit, {
          signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json' }
        });
        if (!response.ok) continue;
        const usable = (await response.json()).map(stationFrom).filter(Boolean);
        if (!usable.length) continue;
        usingFallback = false;
        setStations(usable);
        writeLocal('catalog', { saved: Date.now(), stations });
        break;
      } catch { /* Try the next public mirror. */ }
    }
    loadError = !stations.length;
    loading = false;
    render();
  }

  function selectArea(center, move = true) {
    target = center;
    nearby = stations.map(station => ({ station, km: distance(center, station) }))
      .filter(item => item.km <= 200).sort((a, b) => a.km - b.km).map(item => item.station);
    if (move) {
      tab = 'nearby';
      flyTo(center.lat, center.lon, 0.68);
      setPanelExpanded(true);
    }
    render();
  }

  function render() {
    const list = $('radioList');
    list.replaceChildren();
    $('radioSource').textContent = usingFallback ? '正在使用目录快照' : '';
    $('radioLocal').textContent = target ? locationLabel(target) + ' · 太阳时 ' + solarTime(target.lon) : '';
    document.querySelectorAll('[data-radio-tab]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.radioTab === tab));
    });
    const data = tab === 'favorites' ? [...favorites.values()] : tab === 'history' ? history : nearby;
    if (!data.length) {
      const message = document.createElement('p');
      message.className = 'radio-message';
      message.textContent = tab === 'favorites' ? '还没有收藏的电台。' : tab === 'history' ? '播放过的电台会出现在这里。' :
        loading && !stations.length ? '正在连接全球电台目录…' : loadError ? '暂时连不上电台目录。' :
        target ? '这个位置 200 公里内暂无可播放的电台。' : '点击地球上的绿点，查看附近 200 公里内的电台。';
      list.append(message);
      if (loadError && tab === 'nearby') {
        const retry = document.createElement('button');
        retry.textContent = '重试';
        retry.addEventListener('click', load);
        list.append(retry);
      }
      return;
    }
    for (const station of data) {
      const item = document.createElement('div');
      item.className = 'station-row';
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'station-name';
      choose.textContent = station.name;
      if (playing?.id === station.id) choose.setAttribute('aria-current', 'true');
      choose.addEventListener('click', () => play(station));
      const favorite = document.createElement('button');
      favorite.type = 'button';
      favorite.className = 'station-star';
      favorite.textContent = favorites.has(station.id) ? '★' : '☆';
      favorite.setAttribute('aria-label', (favorites.has(station.id) ? '取消收藏 ' : '收藏 ') + station.name);
      favorite.addEventListener('click', () => {
        if (favorites.has(station.id)) favorites.delete(station.id);
        else favorites.set(station.id, station);
        writeLocal('favorites', [...favorites.values()]);
        if (tab === 'favorites') render();
        else {
          favorite.textContent = favorites.has(station.id) ? '★' : '☆';
          favorite.setAttribute('aria-label', (favorites.has(station.id) ? '取消收藏 ' : '收藏 ') + station.name);
        }
      });
      item.append(choose, favorite);
      list.append(item);
    }
  }

  function syncPlayer() {
    if (!playing) return;
    const paused = audio.paused || playError;
    $('radioPlayer').hidden = !active;
    $('radioTitle').textContent = playing.name;
    $('radioStatus').textContent = playError ? '暂时无法播放，可重试或换一台' :
      locationLabel(playing) + ' · 太阳时 ' + solarTime(playing.lon);
    $('radioToggle').textContent = paused ? '▶' : 'Ⅱ';
    $('radioToggle').setAttribute('aria-label', paused ? '播放电台' : '暂停电台');
  }

  function play(station) {
    playing = station;
    playError = false;
    clearTimeout(playTimeout);
    if (audio.src !== station.url || audio.error) audio.src = station.url;
    syncPlayer();
    render();
    const requestedUrl = audio.src;
    playTimeout = setTimeout(() => {
      if (playing?.id !== station.id || audio.src !== requestedUrl) return;
      playError = true;
      audio.pause();
      syncPlayer();
    }, 14000);
    audio.play().catch(error => {
      if (error.name === 'AbortError' || playing?.id !== station.id || audio.src !== requestedUrl) return;
      clearTimeout(playTimeout);
      playError = true;
      syncPlayer();
    });
  }

  audio.addEventListener('playing', () => {
    clearTimeout(playTimeout);
    if (!playing) return;
    history = [playing, ...history.filter(item => item.id !== playing.id)].slice(0, 40);
    writeLocal('history', history);
    syncPlayer();
    if (tab === 'history') render();
  });
  audio.addEventListener('pause', () => { clearTimeout(playTimeout); syncPlayer(); });
  audio.addEventListener('error', () => { clearTimeout(playTimeout); playError = true; syncPlayer(); });
  $('radioToggle').addEventListener('click', () => {
    if (!playing) return;
    if (audio.paused || playError) play(playing);
    else audio.pause();
  });
  $('radioVolume').addEventListener('input', event => {
    audio.volume = Number(event.target.value);
    writeLocal('volume', audio.volume);
  });
  document.querySelectorAll('[data-radio-tab]').forEach(button => button.addEventListener('click', () => {
    tab = button.dataset.radioTab;
    setPanelExpanded(true);
    render();
  }));
  function setPanelExpanded(open) {
    panel.classList.toggle('radio-expanded', open);
    $('radioPanelToggle').setAttribute('aria-expanded', String(open));
  }
  $('radioPanelToggle').addEventListener('click', () => setPanelExpanded(!panel.classList.contains('radio-expanded')));
  setInterval(() => { if (active) { if (target) $('radioLocal').textContent = locationLabel(target) + ' · 太阳时 ' + solarTime(target.lon); syncPlayer(); } }, 30000);

  function setActive(value) {
    active = value;
    points.visible = value;
    panel.hidden = !value;
    $('radioPlayer').hidden = !value || !playing;
    if (!value) audio.pause();
    document.body.classList.toggle('radio-mode', value);
    onMode(value);
    if (value && !stations.length) load();
    render();
  }

  const projected = new THREE.Vector3();
  function findMarker(x, y) {
    if (!active || !markers.length) return null;
    const rect = canvas.getBoundingClientRect();
    let hit = null;
    let threshold = matchMedia('(pointer: coarse)').matches ? 16 : 12;
    for (const marker of markers) {
      if (marker.point.dot(camera.position) <= marker.point.lengthSq()) continue;
      projected.copy(marker.point).project(camera);
      const px = rect.left + (projected.x / 2 + 0.5) * rect.width;
      const py = rect.top + (0.5 - projected.y / 2) * rect.height;
      const d = Math.hypot(x - px, y - py);
      if (d < threshold) { threshold = d; hit = marker.station; }
    }
    return hit;
  }
  return { setActive, findMarker, selectArea, get active() { return active; } };
}
