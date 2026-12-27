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
      if (body) body.style.transform = `rotateX(46deg) rotateY(${bank}deg)`;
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
        <svg viewBox="0 0 120 72" className={styles.planeSvg}>
          <defs>
            <linearGradient id="planeFuselage" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="48%" stopColor="#f4f7f8" />
              <stop offset="100%" stopColor="#c9d7db" />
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
          <path
            d="M18 36c8-1.4 22-8.8 34-18.6 2.2 4.8 3.4 10.4 3.6 16.2H18z"
            fill="url(#planeWingTop)"
          />
          <path
            d="M18 36c8 1.4 22 8.8 34 18.6-2.2-4.8-3.4-10.4-3.6-16.2H18z"
            fill="url(#planeWingBottom)"
          />
          <path
            d="M28 36c10-1.2 28-2.2 48-1.6 12 .4 22 1.6 30 3.2-8 1.8-18 3-30 3.4-20 .6-38-.4-48-1.6-3.2-.4-5.2-1.4-5.2-1.7s2-1.3 5.2-1.7z"
            fill="url(#planeFuselage)"
            stroke="#175864"
            strokeWidth="1.1"
          />
          <path d="M96 34.2c6.4.4 12.2 1.4 16.4 2.6-4.2 1.3-10 2.3-16.4 2.7z" fill="#b4533a" />
          <path d="M34 35.2h10.5l-1.6 4.4H35.2z" fill="#d7e6ea" />
          <path d="M48 35.1h8.4l-1.2 4.2H49z" fill="#d7e6ea" />
          <path d="M60 35.1h8.4l-1.2 4.2H61z" fill="#d7e6ea" />
          <path d="M72 35.2h7.6l-1.1 4H73z" fill="#d7e6ea" />
          <ellipse cx="46" cy="24.5" rx="5.2" ry="2.1" fill="#0f3f48" />
          <ellipse cx="46" cy="47.5" rx="5.2" ry="2.1" fill="#0f3f48" />
          <path d="M24 36l-8-7.2 2.2 7.2L16 43.2z" fill="#175864" />
          <circle cx="90" cy="36.2" r="1.5" fill="#0f3f48" />
        </svg>
      </div>
    </div>
  );
}
