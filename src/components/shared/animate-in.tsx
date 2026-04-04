"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

/**
 * Scroll-triggered fade-in animation wrapper.
 * Use this around Server Component content to add entrance animations
 * without making the content itself a client component.
 *
 * @example
 * <AnimateIn>
 *   <h2>This fades in on scroll</h2>
 * </AnimateIn>
 *
 * <AnimateIn delay={0.2} direction="left">
 *   <Card>Slides in from left</Card>
 * </AnimateIn>
 */
export function AnimateIn({
  children,
  className,
  delay = 0,
  direction = "up",
  once = true,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  direction?: "up" | "down" | "left" | "right" | "none";
  once?: boolean;
}) {
  const directionOffset = {
    up: { y: 24 },
    down: { y: -24 },
    left: { x: 24 },
    right: { x: -24 },
    none: {},
  };

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, ...directionOffset[direction] }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once, margin: "-60px" }}
      transition={{
        duration: 0.5,
        delay,
        ease: [0.25, 0.1, 0.25, 1],
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggered children animation. Each direct child fades in with increasing delay.
 */
export function AnimateStagger({
  children,
  className,
  staggerDelay = 0.1,
  baseDelay = 0,
}: {
  children: ReactNode;
  className?: string;
  staggerDelay?: number;
  baseDelay?: number;
}) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: "-60px" }}
      variants={{
        visible: {
          transition: {
            staggerChildren: staggerDelay,
            delayChildren: baseDelay,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Use as a direct child of AnimateStagger for individual item animation.
 */
export function AnimateStaggerItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 20 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.45, ease: [0.25, 0.1, 0.25, 1] },
        },
      }}
    >
      {children}
    </motion.div>
  );
}
