import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { ToolFileInput } from '../shared/tool-file-input';
import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {Copy,Studio,useUrl} from '../shared/Local';
import {MAX_ARCHIVE, MAX_SOURCE} from './engine';
import type {Job,Result} from './worker';

export default function WebEncryption(){
  const [mode,setMode]=useState<Job['mode']>('encrypt');
  const [source,setSource]=useState('');
  const [password,setPassword]=useState('');
  const [result,setResult]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(false);
  const active=useRef<Worker|null>(null);
  const alive=useRef(true);
  const blob=useMemo(()=>result?new Blob([result],{type:'text/html;charset=utf-8'}):undefined,[result]);
  const url=useUrl(blob);
  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false;active.current?.terminate();};
  },[]);

  function clear(){
    setResult('');
    setError('');
  }
  function stop(){
    active.current?.terminate();
    active.current=null;
    setBusy(false);
    setPassword('');
  }
  async function loadFile(file:File){
    clear();
    setSource('');
    if(file.size>(mode==='encrypt'?MAX_SOURCE:MAX_ARCHIVE)){
      setError(mode==='encrypt'?'Source HTML maksimal 5 MiB.':'Arsip terenkripsi maksimal 8 MiB.');
      return;
    }
    setLoading(true);
    try{
      const data=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
      if(alive.current)setSource(data);
    }catch{
      if(alive.current)setError('File tidak dapat dibaca sebagai UTF-8.');
    }finally{
      if(alive.current)setLoading(false);
    }
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||loading)return;
    clear();
    setBusy(true);
    try{
      const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});
      active.current=worker;
      worker.onmessage=({data}:MessageEvent<Result>)=>{
        if(active.current!==worker)return;
        worker.terminate();
        active.current=null;
        setBusy(false);
        if('error' in data)setError(data.error);
        else{
          setPassword('');
          setResult(data.text);
        }
      };
      worker.onerror=()=>{if(active.current===worker){stop();setError('Pemrosesan lokal gagal. Coba lagi.');}};
      worker.postMessage({mode,source,password} satisfies Job);
    }catch{
      stop();
      setError('Browser ini tidak dapat menjalankan pemrosesan lokal.');
    }
  }
  return <Studio title="Web Enkripsi V2">
    <form onSubmit={submit} aria-busy={busy||loading}>
      <fieldset disabled={busy||loading}>
        <label>Operasi
          <LunarSelect value={mode} onValueChange={selectedValue => {
            setMode(selectedValue==='decrypt'?'decrypt':'encrypt');
            setSource('');setPassword('');clear();
          }}>
            <LunarOption value="encrypt">Enkripsi HTML</LunarOption>
            <LunarOption value="decrypt">Dekripsi arsip</LunarOption>
          </LunarSelect>
        </label>
        <label>File HTML atau teks
          <ToolFileInput accept=".html,.htm,.json,.txt" onChange={event=>{
            const file=event.currentTarget.files?.[0];
            event.currentTarget.value='';
            if(file)void loadFile(file);
          }}/>
        </label>
        <label>{mode==='encrypt'?'Source HTML':'Arsip Nexora'}
          <textarea value={source} rows={7} spellCheck={false} maxLength={MAX_ARCHIVE}
            onChange={event=>{setSource(event.target.value);clear();}}/>
        </label>
        <label>Passphrase
          <input type="password" value={password} autoComplete={mode==='encrypt'?'new-password':'current-password'} maxLength={1024} required
            onChange={event=>{setPassword(event.target.value);clear();}}/>
        </label>
        <button type="submit" className="primary" disabled={!source.trim()}>{mode==='encrypt'?'Enkripsi':'Dekripsi'}</button>
      </fieldset>
    </form>
    {loading&&<p role="status">Membaca file…</p>}
    {busy&&<><p role="status">Memproses secara lokal…</p><button type="button" onClick={stop}>Batalkan</button></>}
    {error&&<p role="alert">{error}</p>}
    {result&&<>
      <label>{mode==='encrypt'?'Arsip HTML terenkripsi':'Source HTML terdekripsi'}
        <textarea rows={7} value={result} readOnly spellCheck={false}/>
      </label>
      <div className="pair">
        <Copy value={result}/>
        {url&&<a download={mode==='encrypt'?'lunar-terenkripsi.html':'lunar-terdekripsi.html'} href={url}>Unduh HTML</a>}
      </div>
    </>}
  </Studio>;
}
