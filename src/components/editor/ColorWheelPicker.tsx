"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hexToRgba, hsvToHex, rgbToHsv } from "@/lib/pixel-utils";

interface ColorWheelPickerProps {
  color: string;
  onPreviewColor: (hex: string) => void;
  onCommitColor: (hex: string) => void;
}

const SIZE = 188;
const CENTER = SIZE / 2;
const OUTER_R = 90;
const INNER_R = 70;
const SQ_HALF = 45;
const SQ_LEFT = CENTER - SQ_HALF;
const SQ_SIZE = SQ_HALF * 2;

export function ColorWheelPicker({
  color,
  onPreviewColor,
  onCommitColor,
}: ColorWheelPickerProps) {
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const svCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragModeRef = useRef<"hue" | "sv" | null>(null);
  const latestHexRef = useRef(color);

  const [hueHint, setHueHint] = useState(() => {
    const [r, g, b] = hexToRgba(color);
    return rgbToHsv(r, g, b).h;
  });
  const [satHint, setSatHint] = useState(() => {
    const [r, g, b] = hexToRgba(color);
    return rgbToHsv(r, g, b).s;
  });

  const hsv = useMemo(() => {
    const [r, g, b] = hexToRgba(color);
    const parsed = rgbToHsv(r, g, b);
    return {
      h: parsed.s > 0.01 ? parsed.h : hueHint,
      s: parsed.v > 0.01 ? parsed.s : satHint,
      v: parsed.v,
    };
  }, [color, hueHint, satHint]);

  // 1회: 바깥쪽 색상 원판(Hue Ring) 픽셀 렌더링
  useEffect(() => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imageData = ctx.createImageData(SIZE, SIZE);
    const data = imageData.data;

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = x + 0.5 - CENTER;
        const dy = y + 0.5 - CENTER;
        const dist = Math.hypot(dx, dy);

        if (dist < INNER_R - 1 || dist > OUTER_R + 1) continue;

        let alpha = 255;
        if (dist < INNER_R) {
          alpha = Math.max(0, Math.round((dist - (INNER_R - 1)) * 255));
        } else if (dist > OUTER_R) {
          alpha = Math.max(0, Math.round((OUTER_R + 1 - dist) * 255));
        }

        let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angle < 0) angle += 360;

        // Pure HSV (S=1, V=1)
        const c = 1;
        const xVal = c * (1 - Math.abs(((angle / 60) % 2) - 1));
        let r = 0;
        let g = 0;
        let b = 0;
        if (angle < 60) {
          r = c;
          g = xVal;
        } else if (angle < 120) {
          r = xVal;
          g = c;
        } else if (angle < 180) {
          g = c;
          b = xVal;
        } else if (angle < 240) {
          g = xVal;
          b = c;
        } else if (angle < 300) {
          r = xVal;
          b = c;
        } else {
          r = c;
          b = xVal;
        }

        const idx = (y * SIZE + x) * 4;
        data[idx] = Math.round(r * 255);
        data[idx + 1] = Math.round(g * 255);
        data[idx + 2] = Math.round(b * 255);
        data[idx + 3] = alpha;
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }, []);

  // Hue 변경 시 내부 채도/명도(S×V) 사각형 갱신
  useEffect(() => {
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, SQ_SIZE, SQ_SIZE);

    ctx.fillStyle = hsvToHex(hsv.h, 1, 1);
    ctx.fillRect(0, 0, SQ_SIZE, SQ_SIZE);

    const whiteGrad = ctx.createLinearGradient(0, 0, SQ_SIZE, 0);
    whiteGrad.addColorStop(0, "rgba(255, 255, 255, 1)");
    whiteGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, SQ_SIZE, SQ_SIZE);

    const blackGrad = ctx.createLinearGradient(0, 0, 0, SQ_SIZE);
    blackGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
    blackGrad.addColorStop(1, "rgba(0, 0, 0, 1)");
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, SQ_SIZE, SQ_SIZE);
  }, [hsv.h]);

  const updateFromHuePoint = useCallback(
    (localX: number, localY: number) => {
      const dx = localX - CENTER;
      const dy = localY - CENTER;
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;

      setHueHint(angle);
      const nextHex = hsvToHex(angle, hsv.s, hsv.v);
      latestHexRef.current = nextHex;
      onPreviewColor(nextHex);
    },
    [hsv.s, hsv.v, onPreviewColor]
  );

  const updateFromSvPoint = useCallback(
    (localX: number, localY: number) => {
      const s = Math.max(0, Math.min(1, (localX - SQ_LEFT) / SQ_SIZE));
      const v = Math.max(0, Math.min(1, 1 - (localY - SQ_LEFT) / SQ_SIZE));

      setHueHint(hsv.h);
      setSatHint(s);
      const nextHex = hsvToHex(hsv.h, s, v);
      latestHexRef.current = nextHex;
      onPreviewColor(nextHex);
    },
    [hsv.h, onPreviewColor]
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const lx = event.clientX - rect.left;
    const ly = event.clientY - rect.top;

    const dx = lx - CENTER;
    const dy = ly - CENTER;
    const dist = Math.hypot(dx, dy);

    if (dist >= INNER_R - 4 && dist <= OUTER_R + 6) {
      dragModeRef.current = "hue";
      event.currentTarget.setPointerCapture(event.pointerId);
      updateFromHuePoint(lx, ly);
      return;
    }

    if (
      lx >= SQ_LEFT - 4 &&
      lx <= SQ_LEFT + SQ_SIZE + 4 &&
      ly >= SQ_LEFT - 4 &&
      ly <= SQ_LEFT + SQ_SIZE + 4
    ) {
      dragModeRef.current = "sv";
      event.currentTarget.setPointerCapture(event.pointerId);
      updateFromSvPoint(lx, ly);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragModeRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const lx = event.clientX - rect.left;
    const ly = event.clientY - rect.top;

    if (dragModeRef.current === "hue") {
      updateFromHuePoint(lx, ly);
    } else {
      updateFromSvPoint(lx, ly);
    }
  };

  const handlePointerUp = () => {
    if (!dragModeRef.current) return;
    dragModeRef.current = null;
    onCommitColor(latestHexRef.current);
  };

  const hueRad = (hsv.h * Math.PI) / 180;
  const hueMidR = (INNER_R + OUTER_R) / 2;
  const hueCursorX = CENTER + Math.cos(hueRad) * hueMidR;
  const hueCursorY = CENTER + Math.sin(hueRad) * hueMidR;

  const svCursorX = SQ_LEFT + hsv.s * SQ_SIZE;
  const svCursorY = SQ_LEFT + (1 - hsv.v) * SQ_SIZE;

  return (
    <div className="mc-panel flex flex-col items-center bg-[#13161b] p-2.5">
      <div
        role="application"
        aria-label="HSV 색상 원판 선택기"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ width: `${SIZE}px`, height: `${SIZE}px`, touchAction: "none" }}
        className="relative cursor-crosshair select-none color-critical"
      >
        {/* Outer Hue Ring */}
        <canvas
          ref={wheelCanvasRef}
          width={SIZE}
          height={SIZE}
          className="block h-full w-full"
        />

        {/* Inner Saturation / Value Square */}
        <canvas
          ref={svCanvasRef}
          width={SQ_SIZE}
          height={SQ_SIZE}
          style={{
            left: `${SQ_LEFT}px`,
            top: `${SQ_LEFT}px`,
            width: `${SQ_SIZE}px`,
            height: `${SQ_SIZE}px`,
          }}
          className="absolute border border-[#333a45]"
        />

        {/* Hue Handle */}
        <span
          aria-hidden="true"
          style={{
            left: `${hueCursorX}px`,
            top: `${hueCursorY}px`,
            backgroundColor: hsvToHex(hsv.h, 1, 1),
          }}
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.85)]"
        />

        {/* S×V Handle */}
        <span
          aria-hidden="true"
          style={{
            left: `${svCursorX}px`,
            top: `${svCursorY}px`,
            backgroundColor: color,
          }}
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.9)]"
        />
      </div>
    </div>
  );
}
