import { useEffect, useRef, useState } from 'react'
import { Button } from './ui'

const BOX = 260 // on-screen size of the round preview, px
const OUT = 600 // saved photo is OUT × OUT px

/**
 * Frame a profile photo before it is saved: drag to move it, slide to zoom in or out.
 * Zooming out past the edges of the picture leaves white around it, so the whole face fits in the circle.
 */
export function PhotoCropper({ file, onCancel, onSave }: { file: File; onCancel: () => void; onSave: (photo: File) => void | Promise<void> }) {
  const [url, setUrl] = useState<string | null>(null)
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)

  useEffect(() => {
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])

  // At zoom 1 the picture just covers the circle; below 1 it shrinks and white shows around it.
  const base = nat ? BOX / Math.min(nat.w, nat.h) : 1
  const dw = nat ? nat.w * base * zoom : BOX
  const dh = nat ? nat.h * base * zoom : BOX
  const left = BOX / 2 - dw / 2 + pos.x
  const top = BOX / 2 - dh / 2 + pos.y

  const save = async () => {
    const img = imgRef.current
    if (!img || !nat) return
    setBusy(true)
    setErr(null)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = OUT
      canvas.height = OUT
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('This browser could not prepare the photo.')
      const k = OUT / BOX
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, OUT, OUT)
      ctx.drawImage(img, left * k, top * k, dw * k, dh * k)
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.9))
      if (!blob) throw new Error('This browser could not prepare the photo.')
      await onSave(new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
    } catch (x) {
      setErr((x as Error).message || 'Upload failed. Try again.')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 p-4" role="dialog" aria-modal="true" aria-label="Adjust photo">
      <div className="w-full max-w-[320px] rounded-2xl bg-surface p-4 shadow-2xl">
        <p className="text-[15px] font-semibold">Adjust photo</p>
        <p className="mt-0.5 text-[12.5px] text-muted">Drag to move. Slide to zoom in or out.</p>
        <div
          className="relative mx-auto mt-3 touch-none overflow-hidden rounded-full border border-line bg-white select-none"
          style={{ width: BOX, height: BOX, cursor: 'grab' }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (d) setPos({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y })
          }}
          onPointerUp={() => { drag.current = null }}
          onPointerCancel={() => { drag.current = null }}
        >
          {url && (
            <img
              ref={imgRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              className="pointer-events-none absolute max-w-none"
              style={{ left, top, width: dw, height: dh }}
            />
          )}
        </div>
        <div className="mt-3 flex items-center gap-2.5">
          <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2)))} className="inline-flex size-8 items-center justify-center rounded-md border border-[#dcdcd9] text-[16px] leading-none">−</button>
          <input type="range" min={0.4} max={3} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" className="min-w-0 flex-1" />
          <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2)))} className="inline-flex size-8 items-center justify-center rounded-md border border-[#dcdcd9] text-[16px] leading-none">+</button>
        </div>
        <div className="mt-1 text-center">
          <button type="button" onClick={() => { setZoom(1); setPos({ x: 0, y: 0 }) }} className="text-[11.5px] text-muted underline">Reset</button>
        </div>
        {err && <p className="mt-2 text-[12px] text-bad-ink">{err}</p>}
        <div className="mt-3 flex justify-end gap-2">
          <Button onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !nat}>{busy ? 'Saving…' : 'Save photo'}</Button>
        </div>
      </div>
    </div>
  )
}
