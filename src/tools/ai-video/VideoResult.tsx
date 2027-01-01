import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useRef, useState } from 'react';
import { useUrl } from '../shared/Local';
import type { VideoResult as Result } from './engine';

type Metadata = { width: number; height: number; duration: number };
const time = (seconds: number) => seconds.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' dtk';

export default function VideoResult({ result, model, requested }: { result: Result; model: string; requested: number }) {
  const source = useUrl(result.blob);
  const video = useRef<HTMLVideoElement>(null);
  const [metadata, setMetadata] = useState<Metadata>();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState('');

  async function toggle() {
    const current = video.current;
    if (!current) return;
    if (!current.paused) current.pause();
    else {
      setError('');
      try { await current.play(); }
      catch { setError('Browser tidak dapat memutar video ini. Unduh berkas untuk membukanya di pemutar lain.'); }
    }
  }

  return <section className="lav-result" aria-label="Hasil video">
    <div className="lav-stage">
      <video ref={video} src={source || undefined} aria-label="Pratinjau Lunar AI Video" preload="metadata"
        playsInline muted={muted} disablePictureInPicture disableRemotePlayback
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
        onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
        onLoadedMetadata={event => {
          const media = event.currentTarget;
          if (Math.max(media.videoWidth, media.videoHeight) > 4096 || media.videoWidth * media.videoHeight > 8_500_000) {
            setError('Resolusi video melebihi batas pratinjau. Unduh berkas untuk membukanya di pemutar lain.');
            return;
          }
          if (media.videoWidth && media.videoHeight && Number.isFinite(media.duration) && media.duration > 0) {
            setMetadata({ width: media.videoWidth, height: media.videoHeight, duration: media.duration });
          }
        }}
        onError={() => {
          setMetadata(undefined);
          setError('Browser tidak dapat membuka pratinjau. Unduh berkas untuk membukanya di pemutar lain.');
        }} />
    </div>
    <div className="lav-playback">
      <button type="button" aria-label={playing ? 'Jeda video' : 'Putar video'} disabled={!metadata} onClick={() => void toggle()}>
        {playing ? <Pause size={18} aria-hidden="true"/> : <Play size={18} aria-hidden="true"/>}
      </button>
      <input type="range" aria-label="Posisi video" min={0} max={metadata?.duration ?? 1} step={0.01}
        disabled={!metadata} value={metadata ? Math.min(position, metadata.duration) : 0}
        aria-valuetext={time(position)} onChange={event => {
          const value = Number(event.target.value);
          if (video.current && metadata) video.current.currentTime = value;
          setPosition(value);
        }}/>
      <button type="button" aria-label={muted ? 'Aktifkan suara' : 'Bisukan video'} disabled={!metadata} onClick={() => setMuted(value => !value)}>
        {muted ? <VolumeX size={18} aria-hidden="true"/> : <Volume2 size={18} aria-hidden="true"/>}
      </button>
    </div>
    {metadata && <p className="lav-meta">{metadata.width} × {metadata.height} · {time(metadata.duration)} · {model}</p>}
    {metadata && metadata.duration + 0.2 < requested && <p>Durasi hasil lebih pendek dari permintaan {time(requested)}.</p>}
    {error && <p role="alert">{error}</p>}
    {source && <a href={source} className="primary lav-download" download={'lunar-ai-video.' + result.extension}>
      Unduh video asli
    </a>}
  </section>;
}
