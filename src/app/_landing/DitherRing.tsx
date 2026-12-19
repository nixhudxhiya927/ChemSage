"use client";

import { useEffect, useRef } from "react";

/**
 * A benzene molecule as a halftone print: six carbons, six hydrogens, the bonds and the
 * delocalised ring, turning slowly while three electrons circle it. Behind it a field of fine dots
 * carries a slow ripple outward from the centre.
 *
 * Spheres are shaded by hand on an offset (hexagonal) grid with one z-buffer, and each cell becomes
 * a dot. On a dark page the dot grows with the light on it; on a light page it is ink on paper,
 * so it grows with the shadow instead. The colours come from the page (--dither-stops for a gradient
 * across the molecule, or --dither-ink for one colour; --dither-glow, --dither-field, and
 * --dither-print: 1 for ink on paper) and are read again when the theme changes.
 * The canvas draws one still frame for anyone who prefers reduced motion; the browser pauses the
 * loop in a background tab.
 */

type Sphere = { x: number; y: number; z: number; r: number };

const CELL = 6; // CSS pixels between dot centres
const EXTENT = 3.0; // molecule radius in model units, used to fit the canvas
const FRAME_MS = 1000 / 40;
const INTRO_MS = 1600;
const ELECTRONS = 3;
const TRAIL = 7;

function buildBenzene(): Sphere[] {
  const spheres: Sphere[] = [];
  const carbons: Array<[number, number]> = [];
  const hydrogens: Array<[number, number]> = [];
  for (let k = 0; k < 6; k++) {
    const angle = (k * Math.PI) / 3 + Math.PI / 6;
    carbons.push([1.4 * Math.cos(angle), 1.4 * Math.sin(angle)]);
    hydrogens.push([2.5 * Math.cos(angle), 2.5 * Math.sin(angle)]);
  }
  const bond = (a: [number, number], b: [number, number], count: number, r: number) => {
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      spheres.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: 0, r });
    }
  };
  for (let k = 0; k < 6; k++) {
    spheres.push({ x: carbons[k][0], y: carbons[k][1], z: 0, r: 0.44 });
    spheres.push({ x: hydrogens[k][0], y: hydrogens[k][1], z: 0, r: 0.27 });
    bond(carbons[k], carbons[(k + 1) % 6], 8, 0.14);
    bond(carbons[k], hydrogens[k], 5, 0.11);
  }
  // The delocalised ring every chemist draws inside the hexagon
  for (let i = 0; i < 56; i++) {
    const angle = (i / 56) * Math.PI * 2;
    spheres.push({ x: 0.8 * Math.cos(angle), y: 0.8 * Math.sin(angle), z: 0, r: 0.1 });
  }
  return spheres;
}

const MOLECULE = buildBenzene();
const LIGHT = (() => {
  const v = [-0.5, 0.6, 0.62];
  const n = Math.hypot(v[0], v[1], v[2]);
  return v.map((c) => c / n);
})();

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export function DitherRing({ className }: { className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let depth = new Float32Array(0);
    let light = new Float32Array(0);
    let spark = new Float32Array(0);
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 };

    const colours = () => {
      const style = getComputedStyle(wrap);
      return {
        ink: style.getPropertyValue("--dither-ink").trim() || "#e8edeb",
        glow: style.getPropertyValue("--dither-glow").trim() || "#45c99c",
        field: style.getPropertyValue("--dither-field").trim() || "#3a4340",
        print: style.getPropertyValue("--dither-print").trim() === "1",
        stops: style
          .getPropertyValue("--dither-stops")
          .split(",")
          .map((stop) => stop.trim())
          .filter(Boolean),
      };
    };
    let palette = colours();
    /** The molecule's fill: the gradient from the lower left to the upper right, or the one ink */
    let bodyFill: string | CanvasGradient = palette.ink;
    const mixInk = () => {
      bodyFill = palette.ink;
      if (palette.stops.length < 2) return;
      try {
        const gradient = ctx.createLinearGradient(width * 0.12, height * 0.88, width * 0.88, height * 0.12);
        palette.stops.forEach((stop, index) => gradient.addColorStop(index / (palette.stops.length - 1), stop));
        bodyFill = gradient;
      } catch {
        // A colour the canvas can't read: the single ink is used.
      }
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(width / CELL) + 1;
      rows = Math.ceil(height / CELL) + 1;
      depth = new Float32Array(cols * rows);
      light = new Float32Array(cols * rows);
      spark = new Float32Array(cols * rows);
      palette = colours();
      mixInk();
    };

    const draw = (time: number) => {
      if (!cols || !rows) return;
      depth.fill(-Infinity);
      light.fill(0);
      spark.fill(0);

      const intro = easeOut(time / INTRO_MS);
      const scale = (Math.min(width, height) / CELL / 2 / EXTENT) * 0.9 * (0.86 + 0.14 * intro);
      const cx = width / CELL / 2;
      const cy = height / CELL / 2;
      // Mostly face-on: the ring spins in its own plane and only wobbles gently out of it
      const yaw = Math.sin(time * 0.00019) * 0.42 + tilt.x * 0.35;
      const pitch = 0.5 + Math.sin(time * 0.00013 + 1.3) * 0.22 + tilt.y * 0.25;
      const roll = time * 0.00016;
      const sy = Math.sin(yaw);
      const cyw = Math.cos(yaw);
      const sp = Math.sin(pitch);
      const cp = Math.cos(pitch);
      const sr = Math.sin(roll);
      const cr = Math.cos(roll);

      // Model space to screen cells: roll in the ring's plane, then yaw (y axis) and pitch (x axis)
      const project = (x: number, y: number, z: number) => {
        const x0 = x * cr - y * sr;
        const y0 = x * sr + y * cr;
        const x1 = x0 * cyw + z * sy;
        const z1 = -x0 * sy + z * cyw;
        return { px: cx + x1 * scale, py: cy - (y0 * cp - z1 * sp) * scale, pz: y0 * sp + z1 * cp };
      };
      // Rows are offset by half a cell, so the dots sit on a hexagonal lattice like a print screen
      const centreX = (gx: number, gy: number) => gx + (gy & 1 ? 0.5 : 0);

      for (const s of MOLECULE) {
        const { px, py, pz } = project(s.x, s.y, s.z);
        const pr = s.r * scale;
        const minY = Math.max(0, Math.floor(py - pr));
        const maxY = Math.min(rows - 1, Math.ceil(py + pr));
        const fade = 0.7 + 0.3 * Math.max(-1, Math.min(1, pz / EXTENT));
        for (let gy = minY; gy <= maxY; gy++) {
          const dy = (gy - py) / pr;
          const minX = Math.max(0, Math.floor(px - pr - 1));
          const maxX = Math.min(cols - 1, Math.ceil(px + pr));
          for (let gx = minX; gx <= maxX; gx++) {
            const dx = (centreX(gx, gy) - px) / pr;
            const d2 = dx * dx + dy * dy;
            if (d2 > 1) continue;
            const nz = Math.sqrt(1 - d2);
            const z = pz + nz * s.r;
            const index = gy * cols + gx;
            if (z <= depth[index]) continue;
            depth[index] = z;
            const lambert = Math.max(0, dx * LIGHT[0] - dy * LIGHT[1] + nz * LIGHT[2]);
            const rim = Math.pow(1 - nz, 3) * 0.25;
            const spec = Math.pow(lambert, 24) * 0.3;
            light[index] = Math.min(1, (0.1 + 0.8 * lambert + spec + rim) * fade);
          }
        }
      }

      // Electrons: three points circling the ring above and below its plane, each with a short trail
      for (let e = 0; e < ELECTRONS; e++) {
        for (let k = 0; k < TRAIL; k++) {
          const phase = time * 0.0011 + (e * Math.PI * 2) / ELECTRONS - k * 0.07;
          const radius = 1.95 + 0.18 * Math.sin(phase * 3 + e);
          const lift = (e % 2 === 0 ? 1 : -1) * (0.55 + 0.12 * Math.sin(phase * 2));
          const { px, py, pz } = project(radius * Math.cos(phase), radius * Math.sin(phase), lift);
          const strength = (1 - k / TRAIL) ** 1.6 * intro;
          const reach = 2;
          for (let gy = Math.max(0, Math.floor(py - reach)); gy <= Math.min(rows - 1, Math.ceil(py + reach)); gy++) {
            for (let gx = Math.max(0, Math.floor(px - reach - 1)); gx <= Math.min(cols - 1, Math.ceil(px + reach)); gx++) {
              const index = gy * cols + gx;
              if (depth[index] > pz + 0.05) continue; // behind the molecule
              const dx = centreX(gx, gy) - px;
              const dy = gy - py;
              spark[index] = Math.min(1, spark[index] + strength * Math.exp(-(dx * dx + dy * dy) / 1.1));
            }
          }
        }
      }

      ctx.clearRect(0, 0, width, height);
      const field = new Path2D();
      const body = new Path2D();
      const glow = new Path2D();
      const half = CELL / 2;
      const fieldRadius = Math.min(cols, rows) / 2;
      const dot = (path: Path2D, gx: number, gy: number, r: number) => {
        const x = (centreX(gx, gy) + 0.5) * CELL - half;
        const y = gy * CELL;
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, Math.PI * 2);
      };

      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          const index = gy * cols + gx;
          if (spark[index] > 0.06) {
            dot(glow, gx, gy, half * Math.sqrt(spark[index]));
            continue;
          }
          if (depth[index] !== -Infinity) {
            const tone = palette.print ? 0.14 + 0.86 * (1 - light[index]) ** 1.4 : light[index];
            const r = half * 0.98 * Math.sqrt(tone * intro);
            if (r > 0.45) dot(body, gx, gy, r);
            continue;
          }
          // The field: fine dots, a slow ripple outward, fading towards the edge of the frame
          const dx = centreX(gx, gy) - cx;
          const dy = gy - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const edge = Math.max(0, 1 - (dist / fieldRadius) ** 2);
          const ripple = 0.5 + 0.5 * Math.sin(dist * 0.38 - time * 0.0014);
          const r = (0.45 + 0.95 * ripple * edge) * edge * intro;
          if (r > 0.3) dot(field, gx, gy, r);
        }
      }

      ctx.fillStyle = palette.field;
      ctx.fill(field);
      ctx.fillStyle = bodyFill;
      ctx.fill(body);
      ctx.fillStyle = palette.glow;
      ctx.fill(glow);
    };

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now - last < FRAME_MS) return;
      elapsed += Math.min(now - last, 100);
      last = now;
      tilt.x += (tilt.tx - tilt.x) * 0.05;
      tilt.y += (tilt.ty - tilt.y) * 0.05;
      draw(elapsed);
    };

    const STILL_TIME = 5200;
    const start = () => {
      cancelAnimationFrame(frame);
      if (still.matches) {
        draw(STILL_TIME);
        return;
      }
      last = performance.now();
      frame = requestAnimationFrame(loop);
    };

    const onPointer = (event: PointerEvent) => {
      tilt.tx = (event.clientX / window.innerWidth - 0.5) * 2;
      tilt.ty = (event.clientY / window.innerHeight - 0.5) * 2;
    };

    const observer = new ResizeObserver(() => {
      resize();
      draw(still.matches ? STILL_TIME : elapsed);
    });
    observer.observe(wrap);
    // The page's theme can change under the drawing: read the colours again
    const themeObserver = new MutationObserver(() => {
      palette = colours();
      mixInk();
      if (still.matches) draw(STILL_TIME);
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    resize();
    start();
    still.addEventListener("change", start);
    window.addEventListener("pointermove", onPointer, { passive: true });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      themeObserver.disconnect();
      still.removeEventListener("change", start);
      window.removeEventListener("pointermove", onPointer);
    };
  }, []);

  return (
    <div ref={wrapRef} className={className}>
      <canvas ref={canvasRef} role="img" aria-label="A benzene ring printed in dots, turning slowly as three electrons circle it" />
    </div>
  );
}
