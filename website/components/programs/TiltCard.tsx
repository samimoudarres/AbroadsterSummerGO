'use client';

import { useRef } from 'react';
import styles from './tilt.module.css';

export function TiltCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);

  function tilt(event: React.PointerEvent<HTMLDivElement>) {
    const card = ref.current;
    if (!card) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { clientX, clientY } = event;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const rect = card.getBoundingClientRect();
      const x = (clientX - rect.left) / rect.width;
      const y = (clientY - rect.top) / rect.height;
      card.style.setProperty('--rx', `${((0.5 - y) * 14).toFixed(2)}deg`);
      card.style.setProperty('--ry', `${((x - 0.5) * 16).toFixed(2)}deg`);
      card.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
      card.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
      card.classList.add(styles.tilting);
    });
  }

  function reset() {
    const card = ref.current;
    if (!card) return;
    cancelAnimationFrame(frame.current);
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
    card.classList.remove(styles.tilting);
  }

  return (
    <div
      ref={ref}
      className={`${styles.tilt} ${className ?? ''}`}
      onPointerMove={tilt}
      onPointerLeave={reset}
    >
      {children}
      <span className={styles.glare} aria-hidden="true" />
    </div>
  );
}
