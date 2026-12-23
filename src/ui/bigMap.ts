// The big map: everything there is to do, what you have found, and where you are. Tap a place (or
// just a spot) and the arrow brings you there.
import { t } from '../i18n';
import { MAP_HALF_SIZE } from '../game/mapData';
import { h, button, modal } from './ui';

export interface Place { x: number; z: number; icon: string; name: string; minor?: boolean } // minor: only when you look closer

export function openMap(bg: HTMLCanvasElement, places: Place[], me: { x: number; z: number; heading: number }, target: [number, number] | null): Promise<[number, number] | null> {
  return new Promise((resolve) => {
    let zoom = 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = h('canvas', { class: 'big-map', tabindex: '0', 'aria-label': t('map') }) as HTMLCanvasElement;
    const label = h('div', { class: 'map-label' }, t('mapHow'));
    const zoomBtn = button('🔍', () => {
      zoom = zoom === 1 ? 2.4 : 1;
      draw();
    });
    zoomBtn.title = t('mapZoom');
    const done = (at: [number, number] | null) => {
      window.removeEventListener('resize', draw);
      close();
      resolve(at);
    };
    const shut = button(t('close'), () => done(null), 'primary esc');
    const close = modal(h('div', { class: 'garage-head' }, h('h2', {}, `🗺️ ${t('map')}`), h('div', { class: 'row tight' }, zoomBtn, shut)), h('div', { class: 'map-frame' }, cv), label);
    cv.closest('.card')!.classList.add('map-card');

    // The part of the city in the picture: all of it, or closer in around you.
    const half = () => MAP_HALF_SIZE / zoom;
    const middle = (v: number) => Math.max(-MAP_HALF_SIZE + half(), Math.min(MAP_HALF_SIZE - half(), v));
    const toScreen = (x: number, z: number, n: number): [number, number] => [((x - middle(me.x) + half()) / (2 * half())) * n, ((z - middle(me.z) + half()) / (2 * half())) * n];
    function draw() {
      const n = Math.round(cv.clientWidth * dpr);
      cv.width = cv.height = n;
      const g = cv.getContext('2d')!, s = bg.width / (2 * MAP_HALF_SIZE);
      g.drawImage(bg, (middle(me.x) - half() + MAP_HALF_SIZE) * s, (middle(me.z) - half() + MAP_HALF_SIZE) * s, 2 * half() * s, 2 * half() * s, 0, 0, n, n);
      const size = Math.max(17, Math.min(26, cv.clientWidth / 26)) * dpr;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of places) {
        if (p.minor && zoom === 1) continue;
        const [x, y] = toScreen(p.x, p.z, n);
        g.beginPath();
        g.arc(x, y, size * 0.72, 0, 7);
        g.fillStyle = '#fff';
        g.fill();
        g.lineWidth = 2 * dpr;
        g.strokeStyle = '#1d2b52';
        g.stroke();
        g.font = `${size}px system-ui, sans-serif`;
        g.fillStyle = '#1d2b52';
        g.fillText(p.icon, x, y + size * 0.06);
      }
      if (target) {
        const [x, y] = toScreen(target[0], target[1], n);
        g.beginPath();
        g.arc(x, y, size, 0, 7);
        g.lineWidth = 4 * dpr;
        g.strokeStyle = '#19c46b';
        g.stroke();
      }
      const [x, y] = toScreen(me.x, me.z, n);
      g.save();
      g.translate(x, y);
      g.rotate(me.heading + Math.PI / 2);
      g.beginPath();
      g.moveTo(0, -size);
      g.lineTo(size * 0.75, size * 0.8);
      g.lineTo(0, size * 0.4);
      g.lineTo(-size * 0.75, size * 0.8);
      g.closePath();
      g.fillStyle = '#ff3d6e';
      g.fill();
      g.lineWidth = 3 * dpr;
      g.strokeStyle = '#fff';
      g.stroke();
      g.restore();
    }
    const nearest = (e: MouseEvent) => {
      const r = cv.getBoundingClientRect(), n = r.width, px = e.clientX - r.left, py = e.clientY - r.top;
      const far = (p: Place) => {
        const [x, y] = toScreen(p.x, p.z, n);
        return Math.hypot(x - px, y - py);
      };
      const best = places.filter((p) => !p.minor || zoom > 1).sort((a, b) => far(a) - far(b))[0];
      const at: [number, number] = [middle(me.x) - half() + (px / n) * 2 * half(), middle(me.z) - half() + (py / n) * 2 * half()];
      return { place: best && far(best) < 24 ? best : null, at };
    };
    cv.addEventListener('pointermove', (e) => (label.textContent = nearest(e).place?.name ?? t('mapHow')));
    cv.addEventListener('click', (e) => {
      const { place, at } = nearest(e);
      done(place ? [place.x, place.z] : at);
    });
    window.addEventListener('resize', draw);
    draw();
  });
}
