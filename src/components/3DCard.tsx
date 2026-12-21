import { ReactNode } from "react";

interface Card3DProps {
  children: ReactNode;
  className?: string;
  intensity?: number;
  glowColor?: string;
}

/**
 * Flat Graphite surface container (kept named Card3D for backwards compatibility across imports).
 * Depth comes from quiet surface steps and hairline borders instead of tilt or glow.
 */
export function Card3D({ children, className = "" }: Card3DProps) {
  return (
    <div
      className={`rounded-xl border border-border bg-card text-card-foreground transition-colors duration-150 ${className}`}
    >
      {children}
    </div>
  );
}

interface FloatingElementProps {
  children: ReactNode;
  className?: string;
  delay?: number;
}

export function FloatingElement({ children, className = "" }: FloatingElementProps) {
  return <div className={className}>{children}</div>;
}

interface PulseGlowProps {
  children: ReactNode;
  className?: string;
  color?: string;
}

export function PulseGlow({ children, className = "" }: PulseGlowProps) {
  return <div className={className}>{children}</div>;
}
