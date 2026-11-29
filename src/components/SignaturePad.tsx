import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Eraser } from 'lucide-react';

/**
 * Finger, stylus or mouse signature. Drawn on a white "paper" surface in both
 * themes so it prints correctly, and exported as a small PNG (about 5-20 KB).
 */
export function SignaturePad({ label, onChange }: { label: string; onChange: (pngDataUrl: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const inked = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });

  /**
   * Matches the drawing buffer to the canvas's on-screen size. It cannot run
   * once on mount: inside a <dialog> the child mounts before showModal(), when
   * the canvas still measures 0 x 0. Resizing clears the drawing, so it only
   * happens while the pad is empty.
   */
  const fit = () => {
    const c = canvas.current;
    if (!c) return;
    const ratio = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const { width, height } = c.getBoundingClientRect();
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (!w || !h || (c.width === w && c.height === h) || inked.current) return;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#15181e';
    ctx.lineWidth = 2.2;
  };
  const fitRef = useRef(fit);
  useEffect(() => {
    fitRef.current = fit;
  });
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ro = new ResizeObserver(() => fitRef.current());
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const exportPng = () => {
    const c = canvas.current;
    if (!c || !c.width || !c.height) return null;
    // Downscale to 480 px wide: plenty for print, small enough to store with the job.
    const scale = Math.min(1, 480 / c.width);
    const out = document.createElement('canvas');
    out.width = Math.round(c.width * scale);
    out.height = Math.round(c.height * scale);
    out.getContext('2d')?.drawImage(c, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  };

  const clear = () => {
    const c = canvas.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    inked.current = false;
    setEmpty(true);
    latest.current(null);
  };

  return (
    <div className="sig">
      <div className="row between">
        <span className="field" style={{ gap: 0 }}>
          {label}
        </span>
        <button type="button" className="btn btn-quiet btn-sm" onClick={clear} disabled={empty}>
          <Eraser aria-hidden="true" /> Clear
        </button>
      </div>
      <canvas
        ref={canvas}
        className="sig-pad"
        role="img"
        aria-label={`${label}: ${empty ? 'empty' : 'signed'}. Draw with a finger, stylus or mouse.`}
        onPointerDown={(e) => {
          fit();
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          last.current = point(e);
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !last.current) return;
          const ctx = e.currentTarget.getContext('2d');
          if (!ctx) return;
          const p = point(e);
          ctx.beginPath();
          ctx.moveTo(last.current.x, last.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          last.current = p;
          // A ref, not state: a quick stroke can end before React re-renders.
          inked.current = true;
          if (empty) setEmpty(false);
        }}
        onPointerUp={() => {
          drawing.current = false;
          last.current = null;
          if (inked.current) latest.current(exportPng());
        }}
        onPointerCancel={() => {
          drawing.current = false;
          last.current = null;
        }}
      />
      <span className="hint">{empty ? 'Sign inside the box.' : 'Signed.'}</span>
    </div>
  );
}
