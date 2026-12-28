'use client';

import Image from 'next/image';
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
      plane.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${heading + 90}deg)`;
      const body = plane.querySelector(`.${styles.planeBody}`) as HTMLElement | null;
      if (body) body.style.transform = `rotate(${bank * 0.35}deg)`;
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
        <Image
          src="/programs-cursor-plane.png"
          alt=""
          width={86}
          height={86}
          priority
          className={styles.planeArt}
          draggable={false}
        />
      </div>
    </div>
  );
}
