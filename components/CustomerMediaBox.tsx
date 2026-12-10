'use client';

import { useEffect, useState } from 'react';
import BenefitsCarousel from './tabeza-benefits/BenefitsCarousel';

// Platform-controlled customer media banner.
//
// An edge-to-edge advert shown above the footer (NOT full screen, NOT
// controllable by the customer). It is not permanently on: it waits, plays
// once, stops, and waits again, so it does not monopolise the screen.
//   - after a short idle delay the advert appears and plays once
//   - video stops on its last frame; a slideshow advances through each slide
//   - it then hides for a longer wait before the next cycle
//   - it has no rounded corners and bleeds edge to edge
//   - it fills the full content width with a fixed height (160px),
//     using object-cover to preserve aspect ratio
//
// Media is created/managed by the platform admin in /system and targeted by
// venue area. PDF is intentionally not supported.

const INITIAL_DELAY_MS = 8_000;
const PLAY_WINDOW_MS = 22_000;
const WAIT_BETWEEN_MS = 45_000;

interface MediaPayload {
  title?: string;
  media_type: 'image' | 'video' | 'slideshow';
  url: string;
  slide_urls: string[];
}

export default function CustomerMediaBox({
  barId,
  onActivate,
}: {
  barId: string;
  onActivate?: () => void;
}) {
  const [media, setMedia] = useState<MediaPayload | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [active, setActive] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoaded(false);
    setMedia(null);
    fetch(`/api/media?barId=${barId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!mounted) return;
        setMedia(data?.media ?? null);
      })
      .catch(() => {
        if (!mounted) return;
        setMedia(null);
      })
      .finally(() => {
        if (mounted) setLoaded(true);
      });

    return () => {
      mounted = false;
    };
  }, [barId]);

  // Start after a short idle delay, play once, then hide and wait.
  useEffect(() => {
    const t = setTimeout(() => setActive(true), INITIAL_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  // Keep each play window bounded, and leave a long quiet gap before the next.
  useEffect(() => {
    const t = setTimeout(() => setActive((v) => !v), active ? PLAY_WINDOW_MS : WAIT_BETWEEN_MS);
    return () => clearTimeout(t);
  }, [active]);

  // Each fresh cycle starts from the first slide.
  useEffect(() => {
    if (active) setSlideIndex(0);
  }, [active]);

  // Advance a slideshow once through its slides, then stop on the last one.
  useEffect(() => {
    if (!active || !loaded || !media || media.media_type !== 'slideshow' || media.slide_urls.length <= 1) return;
    const count = media.slide_urls.length;
    const t = setInterval(() => {
      setSlideIndex((i) => (i + 1 < count ? i + 1 : i));
    }, 3000);
    return () => clearInterval(t);
  }, [active, loaded, media]);

  if (!loaded || !active) return null;

  // No venue media configured → fall back to the Tabeza benefits carousel so
  // the advert slot is still put to use (it never overrides real media).
  if (!media) {
    return <BenefitsCarousel onActivate={onActivate} />;
  }

  return (
    <div
      className="media-advert"
      style={{
        position: 'relative',
        width: '100%',
        height: '160px',
        overflow: 'hidden',
        backgroundColor: '#000',
        borderRadius: 0,
        margin: 0,
      }}
    >
      {media.media_type === 'video' ? (
        <video
          src={media.url}
          autoPlay
          muted
          playsInline
          onEnded={() => setActive(false)}
          className="w-full h-full block"
          style={{ objectFit: 'cover' }}
        />
      ) : media.media_type === 'slideshow' && media.slide_urls.length > 1 ? (
        <img
          src={media.slide_urls[slideIndex] ?? media.url}
          alt={media.title ?? 'Promotion'}
          className="w-full h-full block"
          style={{ objectFit: 'cover' }}
        />
      ) : (
        <img
          src={media.url}
          alt={media.title ?? 'Promotion'}
          className="w-full h-full block"
          style={{ objectFit: 'cover' }}
        />
      )}

      <style>{`
        .media-advert { pointer-events: none; }
      `}</style>
    </div>
  );
}
