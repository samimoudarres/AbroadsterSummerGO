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
    let visible = false;
    let x = stage.clientWidth * 0.62;
    let y = stage.clientHeight * 0.38;
    let targetX = x;
    let targetY = y;
    let heading = -18;
    let targetHeading = heading;
    let bank = 0;
    let lastX = x;
    let lastY = y;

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
    };

    const onLeave = () => {
      visible = false;
      plane.style.opacity = '0';
    };

    const tick = () => {
      x += (targetX - x) * 0.045;
      y += (targetY - y) * 0.045;
      const dx = x - lastX;
      const dy = y - lastY;
      if (Math.hypot(dx, dy) > 0.15) {
        targetHeading = (Math.atan2(dy, dx) * 180) / Math.PI;
      }
      let delta = targetHeading - heading;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      heading += delta * 0.08;
      bank += (Math.max(-18, Math.min(18, delta * 0.55)) - bank) * 0.08;
      lastX = x;
      lastY = y;
      plane.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${heading}deg)`;
      const body = plane.firstElementChild as HTMLElement | null;
      if (body) body.style.transform = `rotateX(58deg) rotateY(${bank}deg)`;
      frame = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    stage.addEventListener('pointerleave', onLeave);
    frame = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerleave', onLeave);
    };
  }, [stageRef]);

  return (
    <div ref={planeRef} className={styles.plane} aria-hidden="true">
      <div className={styles.planeBody}>
        <svg viewBox="0 0 88 88" className={styles.planeSvg}>
          <defs>
            <linearGradient id="planeBody" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fffdf8" />
              <stop offset="100%" stopColor="#d7e6ea" />
            </linearGradient>
            <linearGradient id="planeWing" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2a7a88" />
              <stop offset="100%" stopColor="#175864" />
            </linearGradient>
          </defs>
          <ellipse cx="46" cy="50" rx="18" ry="7" fill="rgba(15,63,72,0.16)" />
          <path
            d="M18 46c8-2 18-3 28-3 12 0 24 2 32 6-8 3-18 5-30 5-12 0-22-2-30-8z"
            fill="url(#planeWing)"
          />
          <path
            d="M44 18c3 8 5 18 5 28 0 12-2 22-5 30-3-8-5-18-5-30 0-10 2-20 5-28z"
            fill="url(#planeBody)"
            stroke="#175864"
            strokeWidth="1.4"
          />
          <path d="M39 28h10l-2 8H41z" fill="#b4533a" />
          <path d="M36 62h16l-3 8H39z" fill="#175864" />
          <circle cx="44" cy="34" r="2.1" fill="#0f3f48" />
        </svg>
      </div>
    </div>
  );
}
