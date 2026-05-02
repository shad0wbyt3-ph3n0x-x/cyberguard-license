import { useEffect, useMemo, useRef } from "react";

/**
 * PhoenixHero — a realistic, layered phoenix rendered in SVG + CSS.
 * Color is driven by the active theme via hsl(var(--primary)) and hsl(var(--secondary)),
 * so it adapts to Sentinel / Phoenix / Azure automatically.
 *
 * Layers (back to front):
 *  1. Aura — radial heat halo, slow pulse
 *  2. Far wing  (back wing, flaps with phase offset)
 *  3. Tail plumes (long curved fronds, slow drift)
 *  4. Body + head + eye + beak
 *  5. Near wing (front wing, primary flap)
 *  6. Ember particles — canvas overlay rising upward
 */
export default function PhoenixHero({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Particle system — embers rising from the bird with flicker + drift
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let w = 0, h = 0, dpr = 1;

    type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; hueShift: number };
    const particles: P[] = [];

    function readThemeColor(varName: string): string {
      const root = getComputedStyle(document.documentElement);
      const v = root.getPropertyValue(varName).trim(); // "H S% L%"
      return v || "20 90% 55%";
    }

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width; h = rect.height;
      canvas!.width = Math.floor(w * dpr);
      canvas!.height = Math.floor(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    function spawn() {
      // origin near the center-lower body of the phoenix
      const cx = w * 0.5 + (Math.random() - 0.5) * w * 0.18;
      const cy = h * 0.62 + (Math.random() - 0.5) * h * 0.05;
      particles.push({
        x: cx,
        y: cy,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -0.6 - Math.random() * 1.1,
        life: 0,
        max: 90 + Math.random() * 90,
        r: 0.8 + Math.random() * 1.8,
        hueShift: (Math.random() - 0.5) * 14,
      });
    }

    let last = performance.now();
    function frame(now: number) {
      const dt = Math.min(40, now - last) / 16.67;
      last = now;

      ctx!.clearRect(0, 0, w, h);

      // Maintain a steady stream of embers
      const target = Math.min(140, Math.floor(w / 8));
      while (particles.length < target) spawn();
      // Random extra spawns for liveliness
      if (Math.random() < 0.35) spawn();

      const primary = readThemeColor("--primary");
      const secondary = readThemeColor("--secondary");

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        p.x += p.vx * dt + Math.sin((p.life + i) * 0.05) * 0.15;
        p.y += p.vy * dt;
        p.vy -= 0.005 * dt; // accelerate upward slightly
        const t = p.life / p.max;
        if (t >= 1) { particles.splice(i, 1); continue; }

        // Color: hot core (secondary/yellow) → cool tail (primary)
        const mix = Math.min(1, t * 1.2);
        const color = mix < 0.5 ? secondary : primary;
        const alpha = (1 - t) * 0.85;

        // glow
        const grd = ctx!.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 6);
        grd.addColorStop(0, `hsla(${color} / ${alpha})`);
        grd.addColorStop(1, `hsla(${color} / 0)`);
        ctx!.fillStyle = grd;
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, p.r * 6, 0, Math.PI * 2);
        ctx!.fill();

        // hot core
        ctx!.fillStyle = `hsla(${color} / ${Math.min(1, alpha + 0.15)})`;
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx!.fill();
      }

      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  // Pre-compute feather paths for the wing fan (shared by both wings)
  const featherPaths = useMemo(() => {
    // Each entry: rotation deg, length, width
    return Array.from({ length: 9 }).map((_, i) => {
      const t = i / 8;
      const angle = -55 + t * 110; // fan from -55° to +55°
      const length = 110 + (1 - Math.abs(0.5 - t) * 1.6) * 70; // longest in middle
      const width = 14 + (1 - Math.abs(0.5 - t) * 1.4) * 10;
      return { angle, length, width, key: i };
    });
  }, []);

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {/* Heat aura */}
      <div className="phoenix-aura" />

      <svg
        viewBox="-300 -260 600 520"
        className="phoenix-svg absolute inset-0 m-auto h-[110%] w-[110%]"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <radialGradient id="px-body" cx="50%" cy="40%" r="60%">
            <stop offset="0%"  stopColor="hsl(var(--secondary))" stopOpacity="1" />
            <stop offset="55%" stopColor="hsl(var(--primary))"   stopOpacity="0.95" />
            <stop offset="100%" stopColor="hsl(var(--primary))"  stopOpacity="0.35" />
          </radialGradient>

          <linearGradient id="px-feather" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%"   stopColor="hsl(var(--secondary))" stopOpacity="0.95" />
            <stop offset="55%"  stopColor="hsl(var(--primary))"   stopOpacity="0.85" />
            <stop offset="100%" stopColor="hsl(var(--primary))"   stopOpacity="0.05" />
          </linearGradient>

          <linearGradient id="px-tail" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%"   stopColor="hsl(var(--secondary))" stopOpacity="0.9" />
            <stop offset="100%" stopColor="hsl(var(--primary))"   stopOpacity="0" />
          </linearGradient>

          <radialGradient id="px-eye" cx="50%" cy="50%" r="50%">
            <stop offset="0%"   stopColor="hsl(var(--background))" stopOpacity="1" />
            <stop offset="60%"  stopColor="hsl(var(--secondary))"  stopOpacity="1" />
            <stop offset="100%" stopColor="hsl(var(--primary))"    stopOpacity="0.6" />
          </radialGradient>

          <filter id="px-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Single feather shape — pointed leaf */}
          <symbol id="px-feather-shape" viewBox="0 -20 200 40" overflow="visible">
            <path
              d="M0 0 C 60 -22, 140 -16, 200 0 C 140 16, 60 22, 0 0 Z"
              fill="url(#px-feather)"
            />
            {/* central rachis */}
            <path d="M0 0 L 200 0" stroke="hsl(var(--secondary))" strokeOpacity="0.35" strokeWidth="1" />
          </symbol>
        </defs>

        {/* Whole bird sways & breathes */}
        <g className="phoenix-body-sway" filter="url(#px-glow)">
          {/* TAIL — long curved plumes */}
          <g className="phoenix-tail" transform="translate(0,40)">
            {Array.from({ length: 7 }).map((_, i) => {
              const t = i / 6;
              const rot = -25 + t * 50;
              const len = 180 + Math.sin(t * Math.PI) * 60;
              return (
                <path
                  key={i}
                  d={`M 0 0 Q ${len * 0.35} ${20 + i * 4}, ${len * 0.7} ${60 + i * 6} T ${len} ${140 + i * 4}`}
                  fill="none"
                  stroke="url(#px-tail)"
                  strokeWidth={6 - Math.abs(3 - i) * 0.6}
                  strokeLinecap="round"
                  transform={`rotate(${rot})`}
                  style={{ animationDelay: `${i * 0.12}s` }}
                  className="phoenix-tail-plume"
                />
              );
            })}
          </g>

          {/* FAR WING (back) — flaps with phase offset and slightly smaller */}
          <g
            className="phoenix-wing-far"
            transform="translate(-10,-10) scale(0.92)"
          >
            <g className="phoenix-wing-far-flap">
              {featherPaths.map((f) => (
                <use
                  key={`far-${f.key}`}
                  href="#px-feather-shape"
                  transform={`rotate(${f.angle}) translate(20,0) scale(${f.length / 200},${f.width / 40})`}
                  opacity={0.75}
                />
              ))}
            </g>
          </g>

          {/* BODY */}
          <g>
            {/* breast */}
            <ellipse cx="0" cy="20" rx="42" ry="60" fill="url(#px-body)" />
            {/* upper body */}
            <ellipse cx="0" cy="-15" rx="36" ry="44" fill="url(#px-body)" />
            {/* neck */}
            <path d="M -16 -40 Q 0 -80, 22 -82 L 30 -64 Q 8 -56, -10 -34 Z" fill="url(#px-body)" />
            {/* head */}
            <circle cx="32" cy="-86" r="22" fill="url(#px-body)" />
            {/* crest feathers */}
            <path d="M 30 -106 Q 26 -134, 50 -140 Q 38 -120, 46 -110 Z" fill="hsl(var(--secondary))" opacity="0.95" />
            <path d="M 38 -106 Q 44 -132, 64 -128 Q 50 -116, 58 -106 Z" fill="hsl(var(--primary))" opacity="0.85" />
            {/* beak */}
            <path d="M 50 -88 L 78 -84 L 50 -80 Z" fill="hsl(var(--secondary))" />
            {/* eye */}
            <circle cx="38" cy="-92" r="4.2" fill="url(#px-eye)" />
            <circle cx="38" cy="-92" r="1.4" fill="hsl(var(--background))" />

            {/* legs hint */}
            <path d="M -8 76 L -10 100" stroke="hsl(var(--primary))" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
            <path d="M 8 76 L 10 100" stroke="hsl(var(--primary))" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
          </g>

          {/* NEAR WING (front) — primary flap */}
          <g
            className="phoenix-wing-near"
            transform="translate(10,-10)"
          >
            <g className="phoenix-wing-near-flap">
              {featherPaths.map((f) => (
                <use
                  key={`near-${f.key}`}
                  href="#px-feather-shape"
                  transform={`rotate(${f.angle}) translate(20,0) scale(${f.length / 200},${f.width / 40})`}
                />
              ))}
            </g>
          </g>
        </g>
      </svg>

      {/* Ember canvas overlay */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
