import { useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import './lunar-controls.css';

const seconds = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' dtk';

export function LunarMediaPreview({ src, poster, label, className, preload = 'metadata' }: {
  src: string; poster?: string; label: string; className?: string; preload?: 'none' | 'metadata';
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState('');
  async function toggle() {
    const player = video.current;
    if (!player) return;
    setError('');
    if (!player.paused) player.pause();
    else {
      try { await player.play(); }
      catch { setError('Video tidak dapat diputar di browser ini.'); }
    }
  }
  return <div className="lunar-media">
    <video ref={video} className={className} src={src} poster={poster} aria-label={label}
      preload={preload} playsInline muted={muted} disablePictureInPicture disableRemotePlayback
      onContextMenu={event => event.preventDefault()} onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
      onDurationChange={event => {
        const duration = event.currentTarget.duration;
        setDuration(Number.isFinite(duration) ? duration : 0);
      }} onError={() => setError('Pratinjau video tidak dapat dibuka.')}/>
    <div className="lunar-media-controls">
      <button type="button" aria-label={playing ? 'Jeda video' : 'Putar video'} onClick={() => void toggle()}>
        {playing ? <Pause size={18} aria-hidden="true"/> : <Play size={18} aria-hidden="true"/>}
      </button>
      <input type="range" aria-label="Posisi video" aria-valuetext={seconds(position)} min={0} max={duration || 1}
        step={0.01} disabled={!duration} value={duration ? Math.min(position, duration) : 0}
        onChange={event => {
          const time = Number(event.target.value);
          if (video.current && duration) video.current.currentTime = time;
          setPosition(time);
        }}/>
      <button type="button" aria-label={muted ? 'Aktifkan suara' : 'Bisukan video'} onClick={() => setMuted(value => !value)}>
        {muted ? <VolumeX size={18} aria-hidden="true"/> : <Volume2 size={18} aria-hidden="true"/>}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
