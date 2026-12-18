import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Modal, Spinner } from '../../components/ui';

const OUTPUT = 512;
const MIN_SIDE = 320;

/**
 * "Crop your photo" (Figma crop modal). Drag to position, slider to zoom.
 * The circle covers the middle 80% of the frame; that square is exported at 512×512.
 */
export function CropModal({ file, onCancel, onSave }: { file: File; onCancel: () => void; onSave: (blob: Blob) => Promise<void> }) {
  const [src, setSrc] = useState<string | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [frame, setFrame] = useState(320);
  const [saving, setSaving] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  // Create the object URL inside the effect so StrictMode's mount/unmount/mount can't revoke a URL still in use.
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFrame(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = img ? (frame / Math.min(img.naturalWidth, img.naturalHeight)) * zoom : 1;
  const clamp = (x: number, y: number) => {
    if (!img) return { x: 0, y: 0 };
    const maxX = Math.max(0, (img.naturalWidth * scale - frame) / 2);
    const maxY = Math.max(0, (img.naturalHeight * scale - frame) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
  };
  // Re-clamp when zooming out would expose an edge.
  const pos = clamp(offset.x, offset.y);

  const onPointerDown = (e: PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: pos.x, oy: pos.y };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    setOffset(clamp(drag.current.ox + e.clientX - drag.current.x, drag.current.oy + e.clientY - drag.current.y));
  };

  const save = async () => {
    if (!img) return;
    setSaving(true);
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext('2d')!;
    const inset = frame * 0.1;
    const side = (frame * 0.8) / scale;
    const sx = img.naturalWidth / 2 + (inset - frame / 2 - pos.x) / scale;
    const sy = img.naturalHeight / 2 + (inset - frame / 2 - pos.y) / scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, OUTPUT, OUTPUT);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    if (!blob) return setSaving(false);
    try {
      await onSave(blob);
    } finally {
      setSaving(false);
    }
  };

  const tooSmall = img && Math.min(img.naturalWidth, img.naturalHeight) < MIN_SIDE;

  return (
    <Modal title="Crop your photo" subtitle="For best results, use a PNG or JPG image at least 320×320px" onClose={onCancel}>
      <div className="stack gap-16">
        <div
          ref={frameRef}
          className="cropper"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          aria-label="Drag to reposition your photo"
          role="img"
        >
          {src && (
          <img
            src={src}
            alt=""
            onLoad={(e) => setImg(e.currentTarget)}
            style={
              img
                ? {
                    width: img.naturalWidth * scale,
                    height: img.naturalHeight * scale,
                    transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))`,
                  }
                : { opacity: 0 }
            }
          />
          )}
          <div className="cropper-mask" />
          <div className="cropper-ring" />
        </div>
        {tooSmall && <p className="hint" style={{ color: 'var(--warn)' }}>This image is smaller than 320×320px, so it may look blurry.</p>}
        <div className="zoom-row">
          <span className="small muted">−</span>
          <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" />
          <span className="small muted">+</span>
        </div>
        <div className="modal-actions" style={{ marginTop: 0 }}>
          <button className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={save} disabled={!img || saving}>
            {saving ? <Spinner /> : 'Save Photo'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
