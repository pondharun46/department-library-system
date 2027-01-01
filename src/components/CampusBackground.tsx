import { useEffect, useRef, useState } from 'react';

export function CampusBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (event: MediaQueryListEvent) =>
      setReducedMotion(event.matches);
    setReducedMotion(media.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.defaultPlaybackRate = 0.5;
    video.playbackRate = 0.5;

    const setRate = () => {
      if (!reducedMotion && !errored) {
        video.playbackRate = 0.5;
      }
    };

    video.addEventListener('loadedmetadata', setRate);
    video.addEventListener('play', setRate);
    video.addEventListener('seeked', setRate);
    video.addEventListener('ended', setRate);

    if (reducedMotion || errored) {
      void video.pause();
    } else {
      void video.play().catch(() => {
        // Autoplay may be blocked until user interaction.
      });
    }

    return () => {
      video.removeEventListener('loadedmetadata', setRate);
      video.removeEventListener('play', setRate);
      video.removeEventListener('seeked', setRate);
      video.removeEventListener('ended', setRate);
    };
  }, [reducedMotion, errored]);

  const handleError = () => {
    setErrored(true);
  };

  return (
    <div className="absolute inset-0 z-0 h-full w-full overflow-hidden bg-[#16301b] pointer-events-none">
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        poster="/campus-poster.webp"
        className={`absolute inset-0 h-full w-full object-cover object-center pointer-events-none ${errored ? 'hidden' : ''}`}
        onError={handleError}
      >
        <source src="/campus-panel.mp4" type="video/mp4" />
      </video>
    </div>
  );
}
