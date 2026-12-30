import { useRef, type RefObject } from 'react';

export interface PlayerControl {
  getTime: () => number | null;
  seek: (seconds: number) => void;
  pause: () => void;
  setRate: (rate: number) => void;
}

interface YTPlayer {
  getCurrentTime?: () => number;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  setPlaybackRate?: (rate: number) => void;
}

declare global {
  interface Window {
    YT?: { Player?: new (el: HTMLIFrameElement) => YTPlayer };
  }
}

function loadYouTubeApi() {
  if (window.YT || document.getElementById('yt-iframe-api')) return;
  const script = document.createElement('script');
  script.id = 'yt-iframe-api';
  script.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(script);
}

/** Reads and controls whichever player (YouTube, local video or audio) is inside the box. */
export function usePlayerControl(box: RefObject<HTMLDivElement | null>, reload: (seconds: number) => void) {
  const yt = useRef<{ frame: HTMLIFrameElement; player: YTPlayer } | null>(null);

  const attach = () => {
    loadYouTubeApi();
    const frame = box.current?.querySelector('iframe');
    if (!frame || !window.YT?.Player) return null;
    if (yt.current?.frame !== frame) yt.current = { frame, player: new window.YT.Player(frame) };
    return yt.current.player;
  };

  const media = () => box.current?.querySelector<HTMLMediaElement>('video, audio');

  const control: PlayerControl = {
    getTime: () => {
      const el = media();
      if (el) return el.currentTime;
      return attach()?.getCurrentTime?.() ?? null;
    },
    seek: (seconds) => {
      const el = media();
      if (el) {
        el.currentTime = seconds;
        void el.play().catch(() => {});
        return;
      }
      const player = attach();
      if (player?.seekTo) {
        player.seekTo(seconds, true);
        player.playVideo?.();
      } else reload(seconds);
    },
    setRate: (rate) => {
      const el = media();
      if (el) el.playbackRate = rate;
      else attach()?.setPlaybackRate?.(rate);
    },
    pause: () => {
      const el = media();
      if (el) el.pause();
      else attach()?.pauseVideo?.();
    },
  };

  // Called when the YouTube frame loads, and again once the API script is ready.
  const connect = () => {
    if (!attach()) window.setTimeout(attach, 1500);
  };

  return { control, connect };
}
