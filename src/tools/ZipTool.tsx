import { useState, type InputHTMLAttributes } from 'react'
import type JSZipType from 'jszip'
import { X, Folder, FileArchive, Download } from 'lucide-react'
import { downloadBlob, ErrorBox, Field, FileDrop, fmtBytes, Progress, Row, uniqueNames } from '../components/ui'

interface Entry { path: string; size: number; compressed: number; obj: JSZipType.JSZipObject }
const MAX_TOTAL = 512 * 1024 * 1024

export default function ZipTool() {
  const [mode, setMode] = useState<'create' | 'extract'>('create')
  const [files, setFiles] = useState<File[]>([])
  const [zipName, setZipName] = useState('files')
  const [level, setLevel] = useState(6)
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [source, setSource] = useState<File | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<{before:number;after:number}|null>(null)

  const addFiles = (incoming: File[]) => setFiles((current) => {
    const seen = new Set(current.map((f) => f.name + ':' + f.size + ':' + f.lastModified))
    return [...current, ...incoming.filter((f) => !seen.has(f.name + ':' + f.size + ':' + f.lastModified))]
  })
  const addFolder = (list: FileList | null) => {
    if (!list) return
    addFiles(Array.from(list))
  }
  const create = async () => {
    setError(null); setProgress(0); setStats(null)
    try {
      if (!files.length) throw new Error('Add at least one file first.')
      if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL) throw new Error('The selected files exceed the 512 MB safety limit. Create smaller archives.')
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      const paths = files.map((f) => (f as File & {webkitRelativePath?:string}).webkitRelativePath || f.name)
      const names = uniqueNames(paths)
      files.forEach((f, i) => zip.file(names[i], f))
      const before = files.reduce((n, f) => n + f.size, 0)
      const blob = await zip.generateAsync({ type: 'blob', compression: level ? 'DEFLATE' : 'STORE', compressionOptions: { level: level || 1 }, streamFiles: true }, (m) => setProgress(Math.round(m.percent)))
      setStats({before,after:blob.size})
      downloadBlob(`${zipName.trim() || 'files'}.zip`, blob)
    } catch (e) { setError((e as Error).message || 'Could not create the ZIP archive.') } finally { setProgress(null) }
  }
  const open = async (f: File) => {
    setSource(f); setEntries(null); setSelected([]); setError(null); setStats(null)
    try {
      if (f.size > MAX_TOTAL) throw new Error('This archive exceeds the 512 MB in-browser safety limit.')
      const JSZip = (await import('jszip')).default
      const zip = await JSZip.loadAsync(f, { checkCRC32: false, createFolders: true })
      const list: Entry[] = []
      zip.forEach((path, obj) => {
        if (!obj.dir) {
          const meta = (obj as unknown as { _data?: { uncompressedSize?:number; compressedSize?:number } })._data
          list.push({path,size:meta?.uncompressedSize ?? 0,compressed:meta?.compressedSize ?? 0,obj})
        }
      })
      if (!list.length) throw new Error('The archive contains no files.')
      const expandedSize = list.reduce((n, entry) => n + entry.size, 0)
      if (expandedSize > MAX_TOTAL) throw new Error('The archive expands beyond the 512 MB in-browser safety limit. Use a smaller archive to avoid exhausting browser memory.')
      setEntries(list.sort((a,b)=>a.path.localeCompare(b.path)))
      setSelected(list.map((e)=>e.path))
    } catch (e) { setError((e as Error).message || 'This file could not be opened as a ZIP archive. It may be corrupted or unsupported.') }
  }
  const downloadSelected = async () => {
    if (!entries) return
    setProgress(0); setError(null)
    try {
      const zip = new (await import('jszip')).default()
      const wanted = entries.filter((e)=>selected.includes(e.path))
      if (!wanted.length) throw new Error('Select at least one file to extract.')
      for (const [i,e] of wanted.entries()) {
        zip.file(e.path, await e.obj.async('uint8array'))
        setProgress(Math.round((i+1)/wanted.length*75))
      }
      const blob = await zip.generateAsync({type:'blob',compression:'STORE'},m=>setProgress(75+Math.round(m.percent*.25)))
      downloadBlob(`${(source?.name || 'archive').replace(/\.zip$/i,'')}-extracted.zip`,blob)
    } catch (e) { setError((e as Error).message || 'Could not extract selected files.') } finally { setProgress(null) }
  }
  const saveOne = async (entry: Entry) => {
    try { downloadBlob(entry.path.split('/').pop() || 'file', await entry.obj.async('blob')) }
    catch { setError(`Could not extract ${entry.path}. The archive entry may be damaged.`) }
  }
  const total = files.reduce((s,f)=>s+f.size,0)
  const extractedSize = entries?.reduce((n,e)=>n+e.size,0) ?? 0

  return <>
    <div className="seg" role="group" aria-label="Mode" style={{alignSelf:'flex-start'}}>
      <button aria-pressed={mode==='create'} onClick={()=>{setMode('create');setError(null)}}>Create ZIP</button>
      <button aria-pressed={mode==='extract'} onClick={()=>{setMode('extract');setError(null)}}>Extract ZIP</button>
    </div>
    <p className="muted" style={{margin:'0 0 12px',fontSize:13}}><strong>Private by design:</strong> files are processed entirely in your browser and are never uploaded.</p>
    <ErrorBox message={error}/>
    {mode==='create' ? <>
      <FileDrop multiple disabled={progress!==null} onFiles={addFiles} label="Drop files here or click to choose" hint="Multiple files supported. Use Add folder to preserve nested directory structure."/>
      <Row>
        <label className="btn" style={{position:'relative',overflow:'hidden'}}> <Folder size={15}/> Add folder <input aria-label="Add folder" type="file" multiple {...{webkitdirectory:'',directory:''} as InputHTMLAttributes<HTMLInputElement>} onChange={e=>{addFolder(e.target.files);e.target.value=''}} style={{position:'absolute',inset:0,opacity:0,cursor:'pointer'}}/></label>
      </Row>
      {files.length>0 && <>
        <ul style={{margin:0,padding:0,listStyle:'none',display:'grid',gap:6,maxHeight:280,overflow:'auto'}}>
          {files.map((f,i)=><li key={i} style={{display:'flex',gap:8,alignItems:'center',minWidth:0}}>
            <span style={{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={(f as File & {webkitRelativePath?:string}).webkitRelativePath||f.name}>{(f as File & {webkitRelativePath?:string}).webkitRelativePath||f.name}</span>
            <span className="muted" style={{fontSize:12,whiteSpace:'nowrap'}}>{fmtBytes(f.size)}</span>
            <button className="icon-only" aria-label={`Remove ${f.name}`} onClick={()=>setFiles(files.filter((_,j)=>j!==i))}><X size={14}/></button>
          </li>)}
        </ul>
        <div className="muted" style={{fontSize:13}}>{files.length} file(s) · Original size {fmtBytes(total)}</div>
        <Row>
          <Field label="Archive name"><input value={zipName} onChange={e=>setZipName(e.target.value)}/></Field>
          <Field label="Compression">
            <select value={level} onChange={e=>setLevel(+e.target.value)}><option value={0}>None (fastest)</option><option value={6}>Normal</option><option value={9}>Maximum</option></select>
          </Field>
        </Row>
        {progress!==null && <Progress value={progress} max={100} label="Creating ZIP"/>}
        <Row><button className="btn primary" disabled={progress!==null} onClick={create}>{progress!==null?`Compressing… ${progress}%`:'Create and download ZIP'}</button><button className="btn" onClick={()=>{setFiles([]);setStats(null)}}>Clear</button></Row>
        {stats && <div className="stats" aria-live="polite"><div className="stat"><strong>{fmtBytes(stats.before)}</strong><span>Original</span></div><div className="stat"><strong>{fmtBytes(stats.after)}</strong><span>ZIP size</span></div><div className="stat"><strong>{stats.before?Math.round((1-stats.after/stats.before)*100):0}%</strong><span>Size reduction</span></div></div>}
      </>}
    </> : <>
      <FileDrop accept=".zip,application/zip,application/x-zip-compressed" onFiles={f=>open(f[0])} label={source?`${source.name} · choose another archive`:'Drop a ZIP archive here or click to choose'} hint="ZIP contents are inspected locally. Nothing is uploaded."/>
      {entries && <>
        <div className="muted" style={{fontSize:13}}><FileArchive size={14} style={{verticalAlign:-2}}/> {entries.length} files · {fmtBytes(extractedSize)} uncompressed · Archive {source?fmtBytes(source.size):''}</div>
        <Row><button className="btn" onClick={()=>setSelected(selected.length===entries.length?[]:entries.map(e=>e.path))}>{selected.length===entries.length?'Deselect all':'Select all'}</button><button className="btn primary" disabled={!selected.length||progress!==null} onClick={downloadSelected}><Download size={15}/> Download selected as ZIP</button></Row>
        <ul style={{margin:0,padding:0,listStyle:'none',display:'grid',gap:6,maxHeight:380,overflow:'auto'}}>
          {entries.map(e=><li key={e.path} style={{display:'flex',gap:8,alignItems:'center',minWidth:0}}>
            <input type="checkbox" checked={selected.includes(e.path)} onChange={ev=>setSelected(cur=>ev.target.checked?[...cur,e.path]:cur.filter(p=>p!==e.path))} aria-label={`Select ${e.path}`}/>
            <span style={{flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={e.path}>{e.path}</span>
            <span className="muted" style={{fontSize:12,whiteSpace:'nowrap'}}>{fmtBytes(e.size)}</span>
            <button className="btn" onClick={()=>saveOne(e)}>Save</button>
          </li>)}
        </ul>
        {progress!==null && <Progress value={progress} max={100} label="Extracting selected files"/>}
      </>}
    </>}
  </>
}
