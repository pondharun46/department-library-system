import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Html5Qrcode,
  Html5QrcodeSupportedFormats,
} from 'html5-qrcode';
import { X, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (value: string) => void;
}

const SUPPORTED_FORMATS: Array<Html5QrcodeSupportedFormats> = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

const QRBOX: (viewfinderWidth: number, viewfinderHeight: number) => {
  width: number;
  height: number;
} = (viewfinderWidth, viewfinderHeight) => ({
  width: Math.min(340, Math.floor(viewfinderWidth * 0.85)),
  height: Math.min(160, Math.floor(viewfinderHeight * 0.45)),
});

const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
};

export function BarcodeScannerModal({
  open,
  onClose,
  onScan,
}: BarcodeScannerModalProps) {
  const scannerId = useId();
  const scannerIdRef = useRef<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onScanRef = useRef(onScan);
  const isMountedRef = useRef(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  onScanRef.current = onScan;
  scannerIdRef.current = scannerId;

  const surfaceError = (message: string, error?: unknown) => {
    console.error('[BarcodeScannerModal]', error ?? message);
    setCameraError(message);
    setIsStarting(false);
    setIsScanning(false);
    scannerRef.current = null;
  };

  const stopScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    scannerIdRef.current = null;
    isMountedRef.current = false;
    setIsScanning(false);
    setIsStarting(false);

    if (scanner) {
      try {
        await scanner.stop();
      } catch {
        // Ignore stop errors; we are tearing down regardless.
      }
      try {
        scanner.clear();
      } catch {
        // Ignore clear errors.
      }
    }
  }, []);

  const hasCamera = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return false;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.some((d) => d.kind === 'videoinput');
    } catch {
      return false;
    }
  };

  const startCamera = useCallback(async (scanner: Html5Qrcode) => {
    const configs = [{ facingMode: 'environment' }, {}];
    let lastError: unknown = null;

    for (const config of configs) {
      if (!isMountedRef.current || scannerRef.current !== scanner) {
        return;
      }

      try {
        setIsStarting(true);
        await scanner.start(
          config,
          {
            fps: 10,
            qrbox: QRBOX,
            videoConstraints: VIDEO_CONSTRAINTS,
          },
          (decodedText: string) => {
            if (isMountedRef.current && scannerRef.current === scanner) {
              onScanRef.current(decodedText);
              void stopScanner();
            }
          },
          () => {
            // Continuous scanning reports "no code found" repeatedly;
            // only surface persistent permission/camera errors below.
          }
        );
        if (isMountedRef.current && scannerRef.current === scanner) {
          setIsScanning(true);
          setIsStarting(false);
        }
        return;
      } catch (error) {
        lastError = error;
        console.error('[BarcodeScannerModal] camera config failed:', config, error);
      }
    }

    if (!isMountedRef.current || scannerRef.current !== scanner) {
      return;
    }

    setIsStarting(false);

    if (!(await hasCamera())) {
      surfaceError(
        'No camera found. Connect a webcam or type the ID manually.',
        lastError,
      );
      return;
    }

    const message =
      lastError instanceof Error
        ? lastError.message
        : 'Unable to access the camera.';
    surfaceError(
      message.includes('permission') ||
      message.includes('not allowed') ||
      message.includes('denied')
        ? 'Camera permission was denied. You can still type the ID manually.'
        : message.includes('camera') ||
          message.includes('device') ||
          message.includes('track')
          ? 'No camera found. Connect a webcam or type the ID manually.'
          : 'Unable to start the camera. Type the ID manually instead.',
      lastError,
    );
  }, [stopScanner]);

  useEffect(() => {
    isMountedRef.current = true;

    if (!open) {
      void stopScanner();
      return () => {
        isMountedRef.current = false;
        void stopScanner();
      };
    }

    setCameraError(null);
    setIsScanning(false);
    setIsStarting(false);

    if (!containerRef.current) {
      surfaceError('Scanner target element was not found in the DOM.');
      return () => {
        isMountedRef.current = false;
        void stopScanner();
      };
    }

    let scanner: Html5Qrcode;
    try {
      scanner = new Html5Qrcode(scannerId, {
        formatsToSupport: SUPPORTED_FORMATS,
        useBarCodeDetectorIfSupported: true,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false,
      });
    } catch (error) {
      surfaceError('Failed to create the barcode scanner.', error);
      return () => {
        isMountedRef.current = false;
        void stopScanner();
      };
    }
    scannerRef.current = scanner;

    const raf = requestAnimationFrame(() => {
      if (!isMountedRef.current) {
        return;
      }
      void startCamera(scanner);
    });

    return () => {
      isMountedRef.current = false;
      cancelAnimationFrame(raf);
      void stopScanner();
    };
  }, [open, scannerId, startCamera, stopScanner]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-primary-950/40 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label="Barcode Scanner"
    >
      <div className="mx-auto w-full max-w-lg rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h3 className="font-serif text-xl font-semibold text-primary-900">
            Scan Barcode / ID Card
          </h3>
          <button
            type="button"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            onClick={onClose}
            aria-label="Close scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {cameraError && (
            <div
              className="rounded-lg border border-error-100 bg-error-50 p-4 text-sm text-error-700"
            >
              <div className="flex items-start gap-2 mb-2">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span className="font-medium">Camera unavailable</span>
              </div>
              <p>{cameraError}</p>
            </div>
          )}

          {isStarting && !cameraError && !isScanning && (
            <p className="text-center text-xs text-gray-500">
              Starting camera…
            </p>
          )}

          <div className="relative max-w-xs mx-auto">
            <div
              ref={containerRef}
              id={scannerId}
              className="w-full min-h-[260px]"
            />
          </div>

          {isScanning && !cameraError && (
            <p className="text-center text-xs text-gray-500">
              Point the camera at the barcode. Scanning stops automatically
              once a code is detected.
            </p>
          )}

          <div className="flex justify-end pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isScanning || isStarting}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
