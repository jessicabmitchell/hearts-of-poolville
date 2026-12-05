'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';

/** Part of the turned photo to keep, as fractions of its width and height. */
type Crop = { x: number; y: number; w: number; h: number };

const BIGGEST = 1600;
const SHOWN = 420;

/**
 * Draw the photo turned and cropped onto `canvas`, no bigger than `max` pixels on its longest side.
 * Drawing it again also leaves out the hidden location data phones put in photos.
 */
function draw(canvas: HTMLCanvasElement, photo: ImageBitmap, turn: number, crop: Crop | null, max: number) {
  const sideways = turn % 180 !== 0;
  const fullW = sideways ? photo.height : photo.width;
  const fullH = sideways ? photo.width : photo.height;
  const c = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const scale = Math.min(1, max / Math.max(fullW * c.w, fullH * c.h));
  canvas.width = Math.max(1, Math.round(fullW * c.w * scale));
  canvas.height = Math.max(1, Math.round(fullH * c.h * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-c.x * fullW + fullW / 2, -c.y * fullH + fullH / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(photo, -photo.width / 2, -photo.height / 2);
  ctx.restore();
}

/** The photo as a JPG, turned, cropped, and shrunk for a quick upload. */
function finish(photo: ImageBitmap, turn: number, crop: Crop | null): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  draw(canvas, photo, turn, crop, BIGGEST);
  return new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
}

/**
 * Turn and crop a tag photo before saving it. Shows the photo with Rotate buttons; drag across it
 * to keep only part of it. `source` is a new photo, or `url` loads the one already saved.
 */
export default function PhotoEditor({
  source,
  url,
  saveLabel,
  busy,
  disabled,
  onSave,
  onCancel,
}: {
  source?: Blob | null;
  url?: string;
  saveLabel: string;
  busy: boolean;
  disabled?: boolean;
  onSave: (photo: Blob) => void;
  onCancel?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [replacement, setReplacement] = useState<Blob | null>(null);
  const [turn, setTurn] = useState(0);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [problem, setProblem] = useState('');

  // Load the photo: a newly chosen one first, then the one passed in, then the saved one.
  useEffect(() => {
    let live = true;
    const blob = replacement ?? source ?? null;
    const load = blob ? Promise.resolve(blob) : url ? fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject())) : null;
    if (!load) return;
    setProblem('');
    load
      .then((b) => createImageBitmap(b, { imageOrientation: 'from-image' }))
      .then((bitmap) => {
        if (!live) return;
        setPhoto(bitmap);
        setTurn(0);
        setCrop(null);
      })
      .catch(() => live && setProblem('This photo could not be opened here. Try taking it again, or choose a JPG.'));
    return () => {
      live = false;
    };
  }, [source, url, replacement]);

  // Show the whole turned photo, with everything outside the crop dimmed.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !photo) return;
    draw(canvas, photo, turn, null, SHOWN * 2);
    if (crop) {
      const ctx = canvas.getContext('2d')!;
      const { width: w, height: h } = canvas;
      ctx.fillStyle = 'rgb(0 0 0 / 0.5)';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.rect(crop.x * w, crop.y * h, crop.w * w, crop.h * h);
      ctx.fill('evenodd');
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(2, w / 200);
      ctx.strokeRect(crop.x * w, crop.y * h, crop.w * w, crop.h * h);
    }
  }, [photo, turn, crop]);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const drag = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!start.current) return;
    const p = point(e);
    const s = start.current;
    setCrop({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const rotate = (by: number) => {
    setTurn((t) => (t + by + 360) % 360);
    setCrop(null);
  };

  return (
    <div className="photo-editor">
      {problem && <p className="error">{problem}</p>}
      {!photo && !problem && <p className="fine">Loading the photo…</p>}
      {photo && (
        <>
          <canvas
            ref={canvasRef}
            className="photo-canvas"
            aria-label="The tag photo. Drag across it to crop."
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = point(e);
              setCrop(null);
            }}
            onPointerMove={drag}
            onPointerUp={(e) => {
              drag(e);
              start.current = null;
              // A tap, not a drag, clears the crop.
              setCrop((c) => (c && c.w > 0.05 && c.h > 0.05 ? c : null));
            }}
          />
          <p className="fine">Drag across the photo to crop it to just the tag.</p>
        </>
      )}
      <div className="tools">
        <button type="button" className="btn ghost small" disabled={!photo} onClick={() => rotate(-90)}>
          ⟲ Rotate left
        </button>
        <button type="button" className="btn ghost small" disabled={!photo} onClick={() => rotate(90)}>
          Rotate right ⟳
        </button>
        {crop && (
          <button type="button" className="btn ghost small" onClick={() => setCrop(null)}>
            Undo crop
          </button>
        )}
        {url && (
          <label className="btn ghost small file-btn">
            Use a different photo
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setReplacement(f);
              }}
            />
          </label>
        )}
      </div>
      <div className="tools">
        <button
          type="button"
          className="btn primary"
          disabled={!photo || busy || disabled}
          onClick={async () => {
            if (!photo) return;
            const blob = await finish(photo, turn, crop);
            if (blob) onSave(blob);
            else setProblem('Could not prepare the photo. Try again.');
          }}
        >
          {busy ? 'Saving…' : saveLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn ghost small" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
