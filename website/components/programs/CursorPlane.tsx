'use client';

import { useEffect, useRef, type RefObject } from 'react';
import styles from './programMap.module.css';

type Props = {
  stageRef: RefObject<HTMLElement | null>;
};

export function CursorPlane({ stageRef }: Props) {
  const planeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const plane = planeRef.current;
    if (!stage || !plane) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    let running = false;
    let visible = false;
    let x = stage.clientWidth * 0.62;
    let y = stage.clientHeight * 0.38;
    let targetX = x;
    let targetY = y;
    let heading = 0;
    let targetHeading = heading;
    let bank = 0;
    let lastX = x;
    let lastY = y;

    const stop = () => {
      if (!running) return;
      running = false;
      window.cancelAnimationFrame(frame);
      frame = 0;
    };

    const tick = () => {
      if (!visible) {
        stop();
        return;
      }
      x += (targetX - x) * 0.055;
      y += (targetY - y) * 0.055;
      const dx = x - lastX;
      const dy = y - lastY;
      if (Math.hypot(dx, dy) > 0.12) {
        targetHeading = (Math.atan2(dy, dx) * 180) / Math.PI;
      }
      let delta = targetHeading - heading;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      heading += delta * 0.09;
      bank += (Math.max(-16, Math.min(16, delta * 0.48)) - bank) * 0.1;
      lastX = x;
      lastY = y;
      plane.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${heading}deg)`;
      const body = plane.querySelector(`.${styles.planeBody}`) as HTMLElement | null;
      if (body) body.style.transform = `rotateX(42deg) rotateY(${bank}deg)`;
      const settled =
        Math.hypot(targetX - x, targetY - y) < 0.2 && Math.abs(delta) < 0.15 && Math.abs(bank) < 0.2;
      if (settled) {
        stop();
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (running || !visible) return;
      running = true;
      frame = window.requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!inside) {
        visible = false;
        plane.style.opacity = '0';
        stop();
        return;
      }
      targetX = event.clientX - rect.left;
      targetY = event.clientY - rect.top;
      if (!visible) {
        x = targetX;
        y = targetY;
        lastX = x;
        lastY = y;
        visible = true;
        plane.style.opacity = '1';
      }
      start();
    };

    const onLeave = () => {
      visible = false;
      plane.style.opacity = '0';
      stop();
    };

    stage.addEventListener('pointermove', onMove, { passive: true });
    stage.addEventListener('pointerleave', onLeave);

    return () => {
      stop();
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
    };
  }, [stageRef]);

  return (
    <div ref={planeRef} className={styles.plane} aria-hidden="true">
      <div className={styles.planeShadow} />
      <div className={styles.planeBody}>
        <svg viewBox="0 0 96 80" className={styles.planeSvg}>
          <defs>
            <linearGradient id="planeFuselage" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="46%" stopColor="#f3f6f7" />
              <stop offset="100%" stopColor="#c5d4d8" />
            </linearGradient>
            <linearGradient id="planeWingTop" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b8d9a" />
              <stop offset="100%" stopColor="#175864" />
            </linearGradient>
            <linearGradient id="planeWingBottom" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1d6571" />
              <stop offset="100%" stopColor="#0f3f48" />
            </linearGradient>
          </defs>
          <path d="M34 40 L18 14.5 L28.5 16.2 L46 36.5 Z" fill="url(#planeWingTop)" />
          <path d="M34 40 L18 65.5 L28.5 63.8 L46 43.5 Z" fill="url(#planeWingBottom)" />
          <path d="M27.2 22.8 L24.4 18.6 L29.6 19.4 Z" fill="#0f3f48" />
          <path d="M27.2 57.2 L24.4 61.4 L29.6 60.6 Z" fill="#0f3f48" />
          <ellipse cx="39.5" cy="24.8" rx="5.4" ry="2.3" fill="#123f48" />
          <ellipse cx="39.5" cy="55.2" rx="5.4" ry="2.3" fill="#123f48" />
          <ellipse cx="41.6" cy="24.8" rx="1.5" ry="1.5" fill="#d7e6ea" />
          <ellipse cx="41.6" cy="55.2" rx="1.5" ry="1.5" fill="#d7e6ea" />
          <path
            d="M22 40c0-4.4 4.8-7.2 14.5-7.6 12-.5 26.2.2 36.8 2.2 5.4 1 9.4 2.8 11.2 5.4-1.8 2.6-5.8 4.4-11.2 5.4-10.6 2-24.8 2.7-36.8 2.2C26.8 47.2 22 44.4 22 40z"
            fill="url(#planeFuselage)"
            stroke="#175864"
            strokeWidth="1.15"
          />
          <path d="M73.5 37.2c5.6.5 10.2 1.6 13.4 2.8-3.2 1.2-7.8 2.3-13.4 2.8z" fill="#b4533a" />
          <path d="M28.5 37.4h7.2c.8 0 1.3.8 1.1 1.6l-.5 2.2h-6.4c-1.2 0-2-.8-2-1.9s.6-1.9 1.6-1.9z" fill="#d7e6ea" />
          <rect x="38.2" y="37.6" width="4.4" height="4.8" rx="1" fill="#d7e6ea" />
          <rect x="44.4" y="37.6" width="4.4" height="4.8" rx="1" fill="#d7e6ea" />
          <rect x="50.6" y="37.6" width="4.4" height="4.8" rx="1" fill="#d7e6ea" />
          <rect x="56.8" y="37.6" width="4.4" height="4.8" rx="1" fill="#d7e6ea" />
          <rect x="63" y="37.6" width="4.2" height="4.8" rx="1" fill="#d7e6ea" />
          <path d="M24.5 40 L16.8 31.2 L20.6 40 L16.8 48.8 Z" fill="#175864" />
          <path d="M20.2 40 L14.6 34.8 L17.4 40 L14.6 45.2 Z" fill="#2a7a88" />
          <circle cx="78.8" cy="40" r="1.45" fill="#0f3f48" />
        </svg>
      </div>
    </div>
  );
}
