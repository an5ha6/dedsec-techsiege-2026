"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { LocateFixed, Minus, Plus, RotateCcw } from "lucide-react";

export interface MapPoint {
  x: number;
  y: number;
  name: string;
  latitude: number;
  longitude: number;
}

interface CityMapProps {
  language: "en" | "kn";
  point: MapPoint;
  onPointChange: (point: MapPoint) => void;
  onLocate: () => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onReset: () => void;
}

const roadPaths = [
  "M-30 55 C 120 70, 180 20, 310 55 S 500 82, 690 28",
  "M-20 168 C 110 135, 178 198, 286 158 S 485 138, 690 183",
  "M-40 276 C 82 230, 174 306, 286 264 S 500 248, 700 300",
  "M90 -20 C 108 80, 80 150, 134 214 S 164 292, 148 390",
  "M285 -24 C 246 60, 320 114, 292 182 S 246 292, 308 380",
  "M500 -20 C 466 78, 520 120, 482 206 S 480 306, 530 390",
  "M-20 110 C 100 118, 210 103, 320 118 S 510 112, 690 122",
  "M-20 222 C 110 212, 210 232, 320 215 S 510 225, 690 210",
];

const KANNADA_MAP_COPY = {
  group: "ಸಂವಾದಾತ್ಮಕ ಮಂಗಳೂರು ನಕ್ಷೆ. ಸ್ಥಳ ಗುರುತನ್ನು ಸರಿಸಲು ಕ್ಲಿಕ್ ಮಾಡಿ ಅಥವಾ ಎಳೆಯಿರಿ. ಬಾಣದ ಕೀಲಿಗಳಿಂದ ಹೊಂದಿಸಿ.",
  selectedPin: "ಆಯ್ಕೆಮಾಡಿದ ನಕ್ಷೆ ಗುರುತು",
  mapHint: "ಮಾದರಿ ನಗರದ ನಕ್ಷೆ · ಗುರುತನ್ನು ಕ್ಲಿಕ್ ಮಾಡಿ ಅಥವಾ ಎಳೆಯಿರಿ",
  zoomIn: "ದೊಡ್ಡದಾಗಿ ನೋಡಿ",
  zoomOut: "ಚಿಕ್ಕದಾಗಿ ನೋಡಿ",
  useLocation: "ನನ್ನ ಸ್ಥಳ ಬಳಸಿ",
  recenter: "ನಕ್ಷೆಯನ್ನು ಮರುಕೇಂದ್ರಗೊಳಿಸಿ",
} as const;

export function CityMap({ language, point, onPointChange, onLocate, zoom, onZoomChange, onReset }: CityMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const copy = language === "kn" ? KANNADA_MAP_COPY : {
    group: "Interactive Mangaluru map. Click or drag to move the location pin. Use arrow keys to adjust the pin.",
    selectedPin: "Selected map pin",
    mapHint: "Demo city map · click or drag the pin",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    useLocation: "Use my location",
    recenter: "Recenter map",
  };

  function movePin(event: PointerEvent<HTMLDivElement>) {
    if (!dragging || !mapRef.current) return;
    const bounds = mapRef.current.getBoundingClientRect();
    const x = Math.max(4, Math.min(96, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.max(8, Math.min(92, ((event.clientY - bounds.top) / bounds.height) * 100));
    onPointChange({ x, y, name: "Pinned location, Mangaluru", latitude: 13 - (y / 100) * 0.2, longitude: 74.78 + (x / 100) * 0.2 });
  }

  function choosePoint(event: PointerEvent<HTMLDivElement>) {
    if (!mapRef.current) return;
    const bounds = mapRef.current.getBoundingClientRect();
    const x = Math.max(4, Math.min(96, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.max(8, Math.min(92, ((event.clientY - bounds.top) / bounds.height) * 100));
    onPointChange({ x, y, name: "Pinned location, Mangaluru", latitude: 13 - (y / 100) * 0.2, longitude: 74.78 + (x / 100) * 0.2 });
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  return (
    <div className="relative h-[320px] overflow-hidden rounded-2xl border border-slate-200 bg-[#e8f0e8] sm:h-[390px]">
      <div
        ref={mapRef}
        role="group"
        aria-label={copy.group}
        tabIndex={0}
        className="absolute inset-0 cursor-crosshair touch-none"
        onPointerDown={choosePoint}
        onPointerMove={movePin}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(event) => {
          const delta = event.shiftKey ? 5 : 1;
          const next = { ...point, name: "Pinned location, Mangaluru" };
          if (event.key === "ArrowLeft") next.x = Math.max(4, point.x - delta);
          else if (event.key === "ArrowRight") next.x = Math.min(96, point.x + delta);
          else if (event.key === "ArrowUp") next.y = Math.max(8, point.y - delta);
          else if (event.key === "ArrowDown") next.y = Math.min(92, point.y + delta);
          else return;
          event.preventDefault();
          next.latitude = 13 - (next.y / 100) * 0.2;
          next.longitude = 74.78 + (next.x / 100) * 0.2;
          onPointChange(next);
        }}
      >
        <div className="absolute inset-[-10%] transition-transform duration-200" style={{ transform: `scale(${zoom})` }}>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_18%_18%,#d9ead7_0_13%,transparent_13.5%),radial-gradient(ellipse_at_76%_82%,#d8e8d4_0_15%,transparent_15.5%),linear-gradient(145deg,#eef3e9,#e3ede6_60%,#edf1e7)]" />
          <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 640 340" preserveAspectRatio="none">
            {roadPaths.map((path, index) => (
              <g key={path}>
                <path d={path} fill="none" stroke="#fff" strokeWidth={index < 6 ? 13 : 8} strokeLinecap="round" />
                <path d={path} fill="none" stroke={index < 6 ? "#cbd5d1" : "#d6dfdb"} strokeWidth={index < 6 ? 1.4 : 1} strokeDasharray={index < 6 ? "0" : "4 5"} />
              </g>
            ))}
            <path d="M390 -10 C 352 58, 404 108, 378 172 S 340 272, 390 360" fill="none" stroke="#9ac9d5" strokeWidth="19" />
            <path d="M390 -10 C 352 58, 404 108, 378 172 S 340 272, 390 360" fill="none" stroke="#d7eef1" strokeWidth="13" />
          </svg>
          <span className="absolute left-[11%] top-[20%] text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Hampankatta</span>
          <span className="absolute left-[58%] top-[29%] text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Kankanady</span>
          <span className="absolute left-[24%] top-[72%] text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Kadri</span>
          <span className="absolute right-[8%] bottom-[15%] text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Mangaluru</span>
          <span className="absolute left-[44%] top-[54%] rounded bg-white/75 px-1.5 py-1 text-[9px] font-semibold text-slate-500">Netravati River</span>
        </div>
        <div
          className="absolute z-10 -translate-x-1/2 -translate-y-full"
          style={{ left: `${point.x}%`, top: `${point.y}%` }}
          aria-label={copy.selectedPin}
        >
          <span className="absolute -inset-2 animate-ping rounded-full bg-blue-500/20" />
          <span className="relative grid size-10 place-items-center rounded-full rounded-bl-sm bg-blue-700 text-white shadow-lg shadow-blue-900/30 ring-4 ring-white">
            <LocateFixed className="size-5" />
          </span>
        </div>
        <span className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/90 px-2.5 py-1.5 text-[10px] font-medium text-slate-500 shadow-sm">
          {copy.mapHint}
        </span>
      </div>
      <div className="absolute right-3 top-3 z-20 flex flex-col gap-1.5">
        <MapButton label={copy.zoomIn} onClick={() => onZoomChange(Math.min(1.5, zoom + 0.1))}><Plus className="size-4" /></MapButton>
        <MapButton label={copy.zoomOut} onClick={() => onZoomChange(Math.max(0.85, zoom - 0.1))}><Minus className="size-4" /></MapButton>
        <MapButton label={copy.useLocation} onClick={onLocate}><LocateFixed className="size-4" /></MapButton>
        <MapButton label={copy.recenter} onClick={onReset}><RotateCcw className="size-4" /></MapButton>
      </div>
    </div>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" title={label} aria-label={label} onPointerDown={(event) => event.stopPropagation()} onClick={onClick} className="grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-blue-200 hover:text-blue-700">{children}</button>;
}
