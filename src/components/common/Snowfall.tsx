import { useEffect, useRef } from 'react';
import { useMotionOK } from '../../hooks/useMotionOK';
import { usePrefs } from '../../store/prefs';
import type { SnowfallProps } from '../contracts';
import { cssVar, fitCanvas, luminance, prefersSaveData } from './canvasFx';
import styles from './Snowfall.module.css';

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  drift: number;
  phase: number;
  alpha: number;
}

/**
 * Gentle snow (P2, §6.2): one aria-hidden canvas behind the content with pointer-events off.
 * 24 flakes on phones, 40 on desktop; paused while the page is hidden. Off under reduced motion,
 * saveData, prefs.snow = false, or when canvas 2D isn't available. App enables it per route (§0).
 */
export function Snowfall({ enabled }: SnowfallProps) {
  const { snow } = usePrefs();
  const motionOK = useMotionOK();
  if (!enabled || !snow || !motionOK || prefersSaveData()) return null;
  return <SnowCanvas />;
}

function SnowCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!canvas || !ctx) return;

    let { w, h } = fitCanvas(canvas, ctx);
    let color = '';
    const pickColor = () => {
      // Snow reads as frost-blue on paper and as cream on the dark themes.
      const bgLum = luminance(cssVar('--bg'));
      color = (bgLum !== null && bgLum < 0.2 ? cssVar('--ink') : cssVar('--frost-line')) || 'rgb(108 147 170)';
    };
    pickColor();

    const count = w < 600 ? 24 : 40;
    const spawn = (anywhere: boolean): Flake => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -6,
      r: 1 + Math.random() * 2.2,
      vy: 14 + Math.random() * 22,
      drift: 6 + Math.random() * 12,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + Math.random() * 0.45,
    });
    const flakes: Flake[] = Array.from({ length: count }, () => spawn(true));

    let raf = 0;
    let last = 0;
    let frame = 0;
    const tick = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      if (++frame % 120 === 0) pickColor();
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      for (const f of flakes) {
        f.phase += dt * 0.8;
        f.y += f.vy * dt * (0.6 + f.r / 4);
        f.x += Math.sin(f.phase) * f.drift * dt;
        if (f.y > h + 6) Object.assign(f, spawn(false));
        if (f.x < -6) f.x = w + 6;
        else if (f.x > w + 6) f.x = -6;
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };

    const start = () => {
      if (raf || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const onResize = () => {
      ({ w, h } = fitCanvas(canvas, ctx));
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return <canvas ref={ref} className={styles.snow} aria-hidden="true" />;
}
