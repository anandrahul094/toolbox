import { useMemo, useState } from 'react'
import { Captions, Copy, Download, Search, Youtube } from 'lucide-react'
import { CopyButton, downloadBlob, ErrorBox, Field, Row } from '../components/ui'

interface Cue { start:number; duration:number; text:string }
interface Track { languageCode:string; name:string; baseUrl:string; kind?:string; isTranslatable?:boolean }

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
function parseJson3(data:unknown):Cue[] {
  const obj=data as {events?:{tStartMs?:number;dDurationMs?:number;segs?:{utf8?:string}[]}[]}
  return (obj.events??[]).flatMap(e=>{
    const text=(e.segs??[]).map(x=>x.utf8??'').join('').replace(/\n/g,' ').trim()
    return text?[{start:(e.tStartMs??0)/1000,duration:(e.dDurationMs??0)/1000,text}]:[]
  })
}
function parseXml(xml:string):Cue[] {
  const doc=new DOMParser().parseFromString(xml,'text/xml')
  if(doc.querySelector('parsererror')) throw new Error('YouTube returned an unreadable caption track.')
  return [...doc.querySelectorAll('text, p')].map(n=>{
    const start=Number(n.getAttribute('start')??Number(n.getAttribute('t')??0)/1000)
    const duration=Number(n.getAttribute('dur')??Number(n.getAttribute('d')??0)/1000)
    return {start,duration,text:(n.textContent??'').replace(/\s+/g,' ').trim()}
  }).filter(x=>x.text)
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
  const [notice,setNotice]=useState('')
  const [thumbnail,setThumbnail]=useState('')
  const [provider,setProvider]=useState<'proxy'|'local'>('proxy')

  const transcript=useMemo(()=>cues.map((c,i)=>`${timestamps?`[${stamp(c.start)}] `:''}${c.text}`).join('\n'),[cues,timestamps])
  const filtered=useMemo(()=>cues.map((cue,index)=>({cue,index})).filter(x=>!query||x.cue.text.toLowerCase().includes(query.toLowerCase())),[cues,query])
  const current=tracks[trackIndex]
  const load=async()=>{
    setError('');setNotice('');setTitle('');setCues([]);setTracks([])
    const id=parseVideoId(input)
    if(!id){setError('Enter a valid YouTube video URL (youtube.com/watch, youtu.be, /shorts/, /embed/ or /live/).');return}
    setBusy(true);setVideoId(id);setThumbnail(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
    try {
      const oembed=await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent('https://www.youtube.com/watch?v='+id)}&format=json`)
      if(oembed.ok){const data=await oembed.json();setTitle(data.title??'YouTube video')}
      else setTitle('YouTube video')
      // This public endpoint is a maintained community proxy, not an official YouTube API.
      // It is optional and may be unavailable or rate-limited; no bypass or fallback scraper is used.
      const endpoint=`https://yt-api.p.rapidapi.com/transcript?id=${id}`
      const response=await fetch(endpoint)
      if(!response.ok) throw new Error(response.status===404?'No captions were found or the video is unavailable.':response.status===429?'The transcript service is rate-limited. Try again later.':'The public caption service is unavailable.')
      const payload=await response.json()
      const segments=Array.isArray(payload)?payload:(payload?.transcript??payload?.data??[])
      const parsed:Cue[]=segments.map((x:{start?:number;offset?:number;duration?:number;text?:string;content?:string})=>({start:Number(x.start??x.offset??0),duration:Number(x.duration??0),text:String(x.text??x.content??'').trim()})).filter(x=>x.text)
      if(!parsed.length) throw new Error('No captions are available for this video, or the service returned an unsupported response.')
      setCues(parsed);setTracks([{languageCode:String(payload?.languageCode??payload?.language??'und'),name:String(payload?.language??'Available captions'),baseUrl:''}])
      setTrackIndex(0);setProvider('proxy')
    } catch(e) {
      setError((e as Error).message || 'Could not load captions.')
      setNotice('This tool currently cannot reliably retrieve arbitrary YouTube captions without a supported public caption provider. YouTube’s official caption-download API requires permission to edit the video. No video URL or file is uploaded to The Toolbox.')
    } finally {setBusy(false)}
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
    {notice&&<div className="notice" role="status">{notice}</div>}
    {videoId&&<div style={{display:'flex',gap:14,alignItems:'center',marginTop:12}}>
      <img src={thumbnail} alt="YouTube video thumbnail" width="160" style={{width:160,maxWidth:'38%',borderRadius:8,objectFit:'cover'}}/>
      <div><strong>{title||'YouTube video'}</strong><div className="muted" style={{fontSize:13}}>Video ID: {videoId}</div></div>
    </div>}
    {cues.length>0&&<>
      <Row>
        <Field label="Caption language"><select value={trackIndex} onChange={e=>setTrackIndex(+e.target.value)}>{tracks.map((t,i)=><option value={i} key={t.languageCode}>{t.name} ({t.languageCode})</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={timestamps} onChange={e=>setTimestamps(e.target.checked)}/> Show timestamps</label>
      </Row>
      <Field label="Search transcript"><div className="search-input"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find words in this transcript"/></div></Field>
      <Row><CopyButton value={transcript}/><button className="btn" onClick={()=>download('txt')}>Download TXT</button><button className="btn" onClick={()=>download('srt')}>Download SRT</button><button className="btn" onClick={()=>download('vtt')}>Download VTT</button></Row>
      <div className="muted" style={{fontSize:13}}>{filtered.length} of {cues.length} caption segments</div>
      <div style={{maxHeight:520,overflow:'auto',border:'1px solid var(--border)',borderRadius:8,padding:12,display:'grid',gap:9}}>
        {filtered.map(({cue,index})=><div key={index} style={{display:'grid',gridTemplateColumns:'76px 1fr',gap:8}}><span className="muted" style={{fontVariantNumeric:'tabular-nums',fontSize:12}}>{timestamps?stamp(cue.start):''}</span><span>{cue.text}</span></div>)}
        {!filtered.length&&<p className="muted">No matching transcript text.</p>}
      </div>
    </>}
    <details className="faq"><summary>Caption access and limitations</summary><p>YouTube’s official captions.download method requires authorization from someone who can edit the video. Public transcript access outside that API relies on undocumented interfaces that can change or be blocked. This page does not claim universal video coverage, and restricted videos remain inaccessible.</p></details>
  </>
}
