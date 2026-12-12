import { useEffect, useRef, useState } from 'react';
import { useMotionOK } from '../../hooks/useMotionOK';
import type { SparkleProps } from '../contracts';
import { cssVar, fitCanvas } from './canvasFx';
import styles from './Sparkle.module.css';

const PARTICLES = 30;
const DURATION_MS = 1500;

/**
 * One-time celebratory sparkle (P2, §5.7): 30 four-point glints over 1.5s, then gone.
 * Plays each time `play` turns true. Off under reduced motion or without canvas 2D.
 */
export function Sparkle({ play }: SparkleProps) {
  const motionOK = useMotionOK();
  const [run, setRun] = useState(0);
  const wasPlaying = useRef(false);

  useEffect(() => {
    if (play && !wasPlaying.current && motionOK) setRun((n) => n + 1);
    wasPlaying.current = play;
  }, [play, motionOK]);

  if (!motionOK || run === 0) return null;
  return <SparkleCanvas key={run} onDone={() => setRun(0)} />;
}

interface Glint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  spin: number;
  color: string;
  delay: number;
}

function SparkleCanvas({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!canvas || !ctx) {
      done.current();
      return;
    }
    const { w, h } = fitCanvas(canvas, ctx);
    const palette = [cssVar('--gold'), cssVar('--banner-gold'), cssVar('--ribbon'), cssVar('--pine')].filter(Boolean);
    const originX = w / 2;
    const originY = Math.min(h * 0.28, 260);
    const glints: Glint[] = Array.from({ length: PARTICLES }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 120 + Math.random() * 260;
      return {
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        size: 3 + Math.random() * 5,
        spin: (Math.random() - 0.5) * 6,
        color: palette[Math.floor(Math.random() * palette.length)] ?? 'gold',
        delay: Math.random() * 0.2,
      };
    });

    const drawGlint = (x: number, y: number, s: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(0, 0, s, 0);
      ctx.quadraticCurveTo(0, 0, 0, s);
      ctx.quadraticCurveTo(0, 0, -s, 0);
      ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.fill();
      ctx.restore();
    };

    let raf = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t;
      const elapsed = (t - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const g of glints) {
        const life = elapsed - g.delay;
        if (life <= 0) continue;
        const p = life / (DURATION_MS / 1000 - g.delay);
        if (p >= 1) continue;
        const x = g.x + g.vx * life;
        const y = g.y + g.vy * life + 260 * life * life;
        ctx.globalAlpha = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
        ctx.fillStyle = g.color;
        drawGlint(x, y, g.size * (1 - p * 0.4), g.spin * life);
      }
      ctx.globalAlpha = 1;
      if (elapsed * 1000 < DURATION_MS) raf = requestAnimationFrame(tick);
      else {
        ctx.clearRect(0, 0, w, h);
        done.current();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={ref} className={styles.sparkle} aria-hidden="true" />;
}
