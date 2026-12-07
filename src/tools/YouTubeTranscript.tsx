import { useMemo, useState } from 'react'
import { Search, Youtube } from 'lucide-react'
import { CopyButton, downloadBlob, ErrorBox, Field, Row } from '../components/ui'

interface Cue { start:number; duration:number; text:string }
interface Track { languageCode:string; name:string; kind?:string }
interface TranscriptResponse { videoId:string; title:string; languageCode:string; languageName:string; tracks:Track[]; cues:Cue[]; error?:string }

function parseVideoId(value:string):string|null {
  try {
    const url=new URL(value.trim())
    if (!['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be','www.youtube-nocookie.com'].includes(url.hostname)) return null
    let id=''
    if(url.hostname==='youtu.be') id=url.pathname.split('/').filter(Boolean)[0] || ''
    else if(url.pathname==='/watch') id=url.searchParams.get('v') || ''
    else if(/^\/(embed|shorts|live)\//.test(url.pathname)) id=url.pathname.split('/')[2] || ''
    return /^[a-zA-Z0-9_-]{11}$/.test(id)?id:null
  } catch { return null }
}
const stamp=(seconds:number, srt=false) => {
  const ms=Math.max(0,Math.floor(seconds*1000)), h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),sec=Math.floor(ms%60000/1000),mill=ms%1000
  return srt ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')},${String(mill).padStart(3,'0')}` : `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}.${String(mill).padStart(3,'0')}`
}

export default function YouTubeTranscript() {
  const [input,setInput]=useState('')
  const [videoId,setVideoId]=useState('')
  const [title,setTitle]=useState('')
  const [tracks,setTracks]=useState<Track[]>([])
  const [trackIndex,setTrackIndex]=useState(0)
  const [cues,setCues]=useState<Cue[]>([])
  const [query,setQuery]=useState('')
  const [timestamps,setTimestamps]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [thumbnail,setThumbnail]=useState('')

  const transcript=useMemo(()=>cues.map(c=>`${timestamps?`[${stamp(c.start)}] `:''}${c.text}`).join('\n'),[cues,timestamps])
  const filtered=useMemo(()=>cues.map((cue,index)=>({cue,index})).filter(x=>!query||x.cue.text.toLowerCase().includes(query.toLowerCase())),[cues,query])

  const fetchTranscript=async(id:string,language?:string)=>{
    setBusy(true);setError('')
    try{
      const params=new URLSearchParams({videoId:id})
      if(language)params.set('lang',language)
      const response=await fetch(`/api/youtube-transcript?${params.toString()}`,{headers:{accept:'application/json'}})
      const payload=await response.json() as TranscriptResponse
      if(!response.ok)throw new Error(payload.error||'Could not retrieve captions for this video.')
      setTitle(payload.title||'YouTube video')
      setTracks(payload.tracks||[])
      const index=(payload.tracks||[]).findIndex(t=>t.languageCode===payload.languageCode)
      setTrackIndex(Math.max(0,index))
      setCues(payload.cues||[])
      setQuery('')
    }catch(e){setError((e as Error).message||'Transcript retrieval failed. Please try again.')}
    finally{setBusy(false)}
  }
  const load=async()=>{
    const id=parseVideoId(input)
    if(!id){setError('Enter a valid YouTube video URL (youtube.com/watch, youtu.be, /shorts/, /embed/ or /live/).');return}
    setVideoId(id);setTitle('');setTracks([]);setCues([]);setQuery('')
    setThumbnail(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
    await fetchTranscript(id)
  }
  const changeLanguage=async(index:number)=>{
    const selected=tracks[index]
    if(!selected||!videoId)return
    setTrackIndex(index)
    await fetchTranscript(videoId,selected.languageCode)
  }
  const download=(format:'txt'|'srt'|'vtt')=>{
    if(!cues.length)return
    let body=''
    if(format==='txt')body=transcript
    else if(format==='srt')body=cues.map((c,i)=>`${i+1}\n${stamp(c.start,true)} --> ${stamp(c.start+c.duration,true)}\n${c.text}\n`).join('\n')
    else body='WEBVTT\n\n'+cues.map(c=>`${stamp(c.start)} --> ${stamp(c.start+c.duration)}\n${c.text}\n`).join('\n')
    downloadBlob(`youtube-transcript-${videoId}.${format}`,new Blob([body],{type:'text/plain;charset=utf-8'}))
  }
  return <>
    <div style={{display:'flex',alignItems:'center',gap:10}}><Youtube size={22} color="#d33"/><strong>Extract available captions from a YouTube video</strong></div>
    <p className="muted">Paste a public video URL. Captions must already exist; this tool does not generate speech-to-text or bypass video restrictions.</p>
    <Field label="YouTube URL"><input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void load()}} placeholder="https://www.youtube.com/watch?v=…"/></Field>
    <Row><button className="btn primary" onClick={()=>void load()} disabled={busy||!input.trim()}>{busy?'Checking captions…':'Get transcript'}</button></Row>
    <ErrorBox message={error}/>
    {videoId&&<div style={{display:'flex',gap:14,alignItems:'center',marginTop:12}}>
      <img src={thumbnail} alt="YouTube video thumbnail" width="160" style={{width:160,maxWidth:'38%',borderRadius:8,objectFit:'cover'}}/>
      <div><strong>{title||'Loading video…'}</strong><div className="muted" style={{fontSize:13}}>Video ID: {videoId}</div></div>
    </div>}
    {cues.length>0&&<>
      <Row>
        <Field label="Caption language"><select value={trackIndex} disabled={busy} onChange={e=>void changeLanguage(+e.target.value)}>{tracks.map((t,i)=><option value={i} key={t.languageCode}>{t.name} ({t.languageCode}){t.kind==='asr'?' · auto-generated':''}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={timestamps} onChange={e=>setTimestamps(e.target.checked)}/> Show timestamps</label>
      </Row>
      <Field label="Search transcript"><div className="search-input"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find words in this transcript"/></div></Field>
      <Row><CopyButton value={transcript}/><button className="btn" onClick={()=>download('txt')}>Download TXT</button><button className="btn" onClick={()=>download('srt')}>Download SRT</button><button className="btn" onClick={()=>download('vtt')}>Download VTT</button></Row>
      <div className="muted" style={{fontSize:13}}>{filtered.length} of {cues.length} caption segments{busy?' · Loading language…':''}</div>
      <div style={{maxHeight:520,overflow:'auto',border:'1px solid var(--border)',borderRadius:8,padding:12,display:'grid',gap:9}}>
        {filtered.map(({cue,index})=><div key={index} style={{display:'grid',gridTemplateColumns:'76px 1fr',gap:8}}><span className="muted" style={{fontVariantNumeric:'tabular-nums',fontSize:12}}>{timestamps?stamp(cue.start):''}</span><span>{cue.text}</span></div>)}
        {!filtered.length&&<p className="muted">No matching transcript text.</p>}
      </div>
    </>}
    <details className="faq"><summary>Caption access and limitations</summary><p>The Toolbox uses its Cloudflare Worker to request publicly available YouTube caption tracks. Videos without captions, private or age-restricted videos, and requests blocked by YouTube cannot be extracted. YouTube may change or rate-limit its caption interface, so availability is not guaranteed.</p></details>
  </>
}
