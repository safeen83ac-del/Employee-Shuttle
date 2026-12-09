import QrScanner from "qr-scanner";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../lib/i18n";

// Live camera QR scanner. Calls onCode once per distinct code (repeats within 3 s are ignored).
export default function Scanner({ onCode }: { onCode: (data: string) => void }) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const last = useRef<{ data: string; at: number } | null>(null);
  const cb = useRef(onCode);
  useEffect(() => {
    cb.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!video.current) return;
    const scanner = new QrScanner(
      video.current,
      (r) => {
        const now = Date.now();
        if (last.current && last.current.data === r.data && now - last.current.at < 3000) return;
        last.current = { data: r.data, at: now };
        if (navigator.vibrate) navigator.vibrate(80);
        cb.current(r.data);
      },
      { preferredCamera: "environment", highlightScanRegion: true, maxScansPerSecond: 8, returnDetailedScanResult: true },
    );
    scanner.start().catch(() => setBlocked(true));
    return () => {
      scanner.stop();
      scanner.destroy();
    };
  }, []);

  return (
    <div className="scanner">
      <video ref={video} playsInline muted />
      {blocked && <p className="error">{t("driver.cameraBlocked")}</p>}
    </div>
  );
}
