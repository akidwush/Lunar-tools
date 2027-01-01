import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { lazy, Suspense, useState, type ChangeEvent } from 'react';
import { Copy, save, Studio } from '../shared/Local';
import {
  aspectRatios, compilePrompt, imageFields, MAX_DESCRIPTION, MAX_EXACT_TEXT, MAX_FIELD,
  motionFields, profiles, type AspectRatio, type Blueprint, type Profile,
} from './engine';

const BlueprintAssistant = lazy(() => import('./BlueprintAssistant'));

export default function PromptStudio() {
  const [profile, setProfile] = useState<Profile>('universal');
  const [ratio, setRatio] = useState<AspectRatio>('');
  const [blueprint, setBlueprint] = useState<Blueprint>({});
  const [strength, setStrength] = useState(45);
  const [duration, setDuration] = useState('');
  const [result, setResult] = useState<ReturnType<typeof compilePrompt>>();
  const [error, setError] = useState('');
  const [assist, setAssist] = useState(false);
  const video = profiles[profile].family === 'video';

  function clearResult() {
    setResult(undefined);
    setError('');
  }

  function field(key: keyof Blueprint, label: string, maxLength = MAX_FIELD, rows = 1) {
    const config = {
      value: blueprint[key] ?? '', maxLength,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = event.target.value;
        setBlueprint((previous) => ({ ...previous, [key]: value }));
        clearResult();
      },
    };
    return <label key={key}>{label}{rows > 1 ? <textarea {...config} rows={rows} /> : <input {...config} />}</label>;
  }

  return <Studio title="Prompt Studio">
    <form onSubmit={(event) => {
      event.preventDefault();
      clearResult();
      try {
        setResult(compilePrompt(blueprint, { profile, aspectRatio: ratio, motionStrength: strength, duration }));
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Gagal menyusun prompt.');
      }
    }}>
      {field('subject', 'Subjek', MAX_DESCRIPTION, 3)}
      <button type="button" aria-expanded={assist} onClick={() => setAssist(open => !open)}>
        {assist ? 'Tutup bantuan AI' : 'Bantuan AI'}
      </button>
      {assist && <Suspense fallback={<p role="status">Memuat bantuan AI…</p>}>
        <BlueprintAssistant key={profile} blueprint={blueprint} profile={profile} onApply={draft => {
          setBlueprint(previous => {
            const next = { ...previous };
            for (const key of Object.keys(draft) as (keyof Blueprint)[]) {
              if (!next[key]?.trim()) next[key] = draft[key];
            }
            return next;
          });
          clearResult();
        }} />
      </Suspense>}
      <div className="pair">
        <label>Profil<LunarSelect value={profile} onValueChange={selectedValue => {
          const value = selectedValue;
          const preset = (Object.keys(profiles) as Profile[]).find((key) => key === value);
          if (preset) { setProfile(preset); clearResult(); }
        }}>
          {Object.entries(profiles).map(([key, value]) => <LunarOption key={key} value={key}>{value.label}</LunarOption>)}
        </LunarSelect></label>
        <label>Rasio aspek<LunarSelect value={ratio} onValueChange={selectedValue => {
          setRatio(aspectRatios.find((value) => value === selectedValue) ?? '');
          clearResult();
        }}>
          <LunarOption value="">Otomatis</LunarOption>
          {aspectRatios.map((value) => <LunarOption key={value}>{value}</LunarOption>)}
        </LunarSelect></label>
      </div>
      <fieldset className="pair">
        <legend>Visual</legend>
        {field('environment', 'Lingkungan')}
        {field('style', 'Gaya')}
        {!video && imageFields.map(([key, label]) => field(key, label))}
        {!video && field('exactText', 'Teks persis', MAX_EXACT_TEXT)}
        {profiles[profile].negative && field('restrictions', 'Prompt negatif (satu per baris)', MAX_FIELD, 2)}
      </fieldset>
      {video && <fieldset className="pair">
        <legend>Gerak</legend>
        {motionFields.map(([key, label]) => field(key, label))}
        <label>Durasi<input value={duration} maxLength={40} onChange={(event) => {
          setDuration(event.target.value); clearResult();
        }} /></label>
        <label>Kekuatan gerak ({strength}%)<input type="range" min="0" max="100" value={strength} onChange={(event) => {
          setStrength(Number(event.target.value)); clearResult();
        }} /></label>
        {field('timeline', 'Timeline (maksimal empat baris)', MAX_FIELD, 3)}
        {field('continuity', 'Kontinuitas (satu per baris)', MAX_FIELD, 2)}
      </fieldset>}
      <button className="primary" type="submit" disabled={!blueprint.subject?.trim()}>Susun prompt</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <>
      <label htmlFor="prompt-studio-result">Prompt</label>
      <textarea id="prompt-studio-result" rows={5} readOnly value={result.prompt} />
      {result.negativePrompt && <>
        <label htmlFor="prompt-studio-negative">Hasil prompt negatif</label>
        <textarea id="prompt-studio-negative" rows={2} readOnly value={result.negativePrompt} />
      </>}
      {'syntax' in result.parameters && result.parameters.syntax && <p>{result.parameters.syntax}</p>}
      <div className="pair">
        <Copy value={result.prompt} />
        <button type="button" onClick={() => save(new Blob([JSON.stringify({ profile, ...result }, null, 2)],
          { type: 'application/json' }), 'lunar-prompt.json')}>Unduh JSON</button>
      </div>
    </>}
  </Studio>;
}
