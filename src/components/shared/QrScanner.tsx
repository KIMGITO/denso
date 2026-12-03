// src/components/shared/QrScanner.tsx
// Reads a QR code with the camera, or from a picture (e.g. a join-code image someone shared
// on WhatsApp, which can't be pointed at with the same phone's camera).
import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { openCamera, stopStream, toCameraError } from '../../utils/camera';
import { Camera, ImageIcon } from 'lucide-react';
import FormSheet, { secondaryBtn } from './FormSheet';

/** The text inside the QR code in this picture, or null. */
export async function readQrFromFile(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    // Large photos are scaled down: faster, and jsQR copes better.
    const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(data.data, data.width, data.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function QrScanner({
  title = 'Scan QR code',
  onResult,
  onClose,
}: {
  title?: string;
  onResult: (text: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');
  const done = useRef(false);

  const finish = (text: string) => {
    if (done.current) return;
    done.current = true;
    onResult(text);
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const tick = () => {
      if (stopped) return;
      const v = video.current;
      if (v && ctx && v.readyState >= 2 && v.videoWidth) {
        const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (hit?.data) {
          finish(hit.data);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };

    (async () => {
      try {
        // Back camera when there is one; a laptop's only webcam otherwise.
        const opened = await openCamera({ prefer: 'environment' });
        if (stopped) {
          stopStream(opened); // closed while the camera was opening: don't leave it on
          return;
        }
        stream = opened;
        const v = video.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play().catch(() => {});
        frame = requestAnimationFrame(tick);
      } catch (err) {
        // The sheet's own "choose a picture" button is the upload fallback.
        setProblem(toCameraError(err).message);
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stopStream(stream);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <FormSheet
      title={title}
      subtitle="Point the camera at the code, or choose a picture of it."
      onClose={onClose}
      footer={
        <button type="button" className={secondaryBtn} onClick={() => file.current?.click()}>
          <span className="inline-flex items-center gap-1.5"><ImageIcon size={14} aria-hidden /> Choose a picture</span>
        </button>
      }
    >
      <div className="relative w-full aspect-square max-h-[60dvh] mx-auto rounded-2xl overflow-hidden bg-black">
        <video ref={video} playsInline muted className="w-full h-full object-cover" />
        {!problem && (
          <div className="pointer-events-none absolute inset-[15%] rounded-2xl border-2 border-amber-400/90" aria-hidden />
        )}
        {problem && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-white/90 text-xs">
            <Camera size={28} aria-hidden />
            {problem}
          </div>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const text = await readQrFromFile(f);
          if (text) finish(text);
          else setProblem('No QR code found in that picture. Try a clearer one.');
        }}
      />
    </FormSheet>
  );
}
