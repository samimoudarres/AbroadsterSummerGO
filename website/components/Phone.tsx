'use client';

import Image from 'next/image';
import { motion, useReducedMotion } from 'framer-motion';
import styles from './Phone.module.css';

type Props = {
  src: string;
  alt: string;
  priority?: boolean;
  className?: string;
};

export function Phone({ src, alt, priority, className }: Props) {
  const reduce = useReducedMotion();
  const img = (
    <Image
      src={src}
      alt={alt}
      width={1125}
      height={1998}
      priority={priority}
      // Keep UI screenshots crisp: skip AVIF/WebP recompress that softens text.
      unoptimized
      quality={100}
      className={styles.img}
      sizes="(max-width: 768px) 78vw, 420px"
    />
  );

  if (reduce) {
    return <div className={`${styles.wrap} ${className ?? ''}`}>{img}</div>;
  }

  return (
    <motion.div
      className={`${styles.wrap} ${className ?? ''}`}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-8% 0px' }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      {img}
    </motion.div>
  );
}
