"use client";

import { useEffect, useRef } from "react";

interface StarWarpCanvasProps {
  active: boolean;
}

interface Star {
  x: number;
  y: number;
  z: number;
  pz: number;
  hue: string;
}

export default function StarWarpCanvas({ active }: StarWarpCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  const speedRef = useRef(active ? 26 : 2.2);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    const STAR_COUNT = 260;
    const palette = ["#e2e8f0", "#99f6e4", "#5eead4", "#fde68a"];
    const stars: Star[] = Array.from({ length: STAR_COUNT }, () => {
      const z = Math.random() * width;
      return {
        x: (Math.random() - 0.5) * width * 1.4,
        y: (Math.random() - 0.5) * height * 1.4,
        z,
        pz: z,
        hue: palette[Math.floor(Math.random() * palette.length)],
      };
    });

    let ringAngle = 0;

    const render = () => {
      const targetSpeed = activeRef.current ? 32 : 2.1;
      speedRef.current += (targetSpeed - speedRef.current) * 0.08;
      const speed = speedRef.current;

      ctx.fillStyle = activeRef.current ? "rgba(12, 17, 23, 0.28)" : "rgba(12, 17, 23, 0.45)";
      ctx.fillRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;

      for (const s of stars) {
        s.pz = s.z;
        s.z -= speed;
        if (s.z <= 1) {
          s.x = (Math.random() - 0.5) * width * 1.4;
          s.y = (Math.random() - 0.5) * height * 1.4;
          s.z = width;
          s.pz = width;
        }

        const sx = (s.x / s.z) * (width * 0.65) + cx;
        const sy = (s.y / s.z) * (width * 0.65) + cy;
        const px = (s.x / s.pz) * (width * 0.65) + cx;
        const py = (s.y / s.pz) * (width * 0.65) + cy;

        const depthRatio = Math.max(0, 1 - s.z / width);
        const lineW = Math.max(0.7, depthRatio * (activeRef.current ? 2.6 : 1.7));

        ctx.beginPath();
        ctx.strokeStyle = s.hue;
        ctx.globalAlpha = Math.min(1, 0.25 + depthRatio * 0.85);
        ctx.lineWidth = lineW;
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();

        // Draw crisp star head during active 3D burst
        if (activeRef.current && depthRatio > 0.45) {
          ctx.beginPath();
          ctx.fillStyle = s.hue;
          ctx.arc(sx, sy, lineW * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle 3D orbital star-start rings around center while working
      if (speed > 5) {
        ringAngle += activeRef.current ? 0.035 : 0.008;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.globalAlpha = Math.min(0.45, (speed - 4) / 30);
        for (let i = 0; i < 3; i++) {
          ctx.save();
          ctx.rotate(ringAngle * (i % 2 === 0 ? 1 : -0.7) + (i * Math.PI) / 3);
          ctx.scale(1, 0.36 + i * 0.14);
          ctx.beginPath();
          ctx.arc(0, 0, 110 + i * 44, 0, Math.PI * 2);
          ctx.strokeStyle = i === 1 ? "#f59e0b" : "#14b8a6";
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <canvas ref={canvasRef} className="star-canvas" aria-hidden="true" />;
}
