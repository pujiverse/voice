import React, { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Settings, Play, Download, Mic, FileAudio, UploadCloud, Plus, Settings2, Trash2, StopCircle, RefreshCw } from 'lucide-react';

interface Voice {
  languageCodes: string[];
  name: string;
  ssmlGender: string;
}

interface GenerationJob {
  id: string;
  text: string;
  filename?: string;
  status: 'idle' | 'processing' | 'done' | 'error';
  url?: string;
  error?: string;
}

export default function App() {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  
  const [selectedLanguage, setSelectedLanguage] = useState<string>('en-US');
  const [selectedVoice, setSelectedVoice] = useState<string>('en-US-Journey-F');
  
  const [pitch, setPitch] = useState<number>(0);
  const [speed, setSpeed] = useState<number>(1);
  const [format, setFormat] = useState<'mp3' | 'wav'>('mp3');
  
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [singleText, setSingleText] = useState('');
  
  const [batchJobs, setBatchJobs] = useState<GenerationJob[]>([]);
  
  const [globalError, setGlobalError] = useState<string | null>(null);
  
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    fetch('/api/voices')
      .then(res => {
        if (!res.ok) {
          return res.json().then(err => {
            throw new Error(err.error || 'Failed to initialize voices');
          });
        }
        return res.json();
      })
      .then((data: Voice[]) => {
        setVoices(data);
        const langs = Array.from(new Set(data.flatMap(v => v.languageCodes))).sort();
        setLanguages(langs);
        if (langs.includes('en-US')) setSelectedLanguage('en-US');
        setGlobalError(null);
      })
      .catch(err => {
        setGlobalError(err.message);
      });
  }, []);

  const availableVoices = voices.filter(v => v.languageCodes.includes(selectedLanguage));

  const handleGenerateSingle = async () => {
    if (!singleText.trim()) return;
    setIsGenerating(true);
    setGlobalError(null);
    setAudioUrl(null);
    
    try {
      const response = await fetch('/api/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: singleText,
          languageCode: selectedLanguage,
          voice: selectedVoice,
          pitch,
          speed,
          format
        })
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      setAudioUrl(url);
    } catch (err: any) {
      setGlobalError(err.message || 'An error occurred during synthesis');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        if (text) {
          setBatchJobs(prev => [...prev, {
            id: Math.random().toString(36).substring(7),
            text,
            filename: file.name.replace(/\.[^/.]+$/, "") + `.${format}`,
            status: 'idle'
          }]);
        }
      };
      reader.readAsText(file);
    }
  };

  const processBatchItem = async (index: number) => {
    const job = batchJobs[index];
    if (job.status === 'processing' || job.status === 'done') return;

    setBatchJobs(prev => {
      const newJobs = [...prev];
      newJobs[index] = { ...newJobs[index], status: 'processing', error: undefined };
      return newJobs;
    });

    try {
      const response = await fetch('/api/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: job.text,
          languageCode: selectedLanguage,
          voice: selectedVoice,
          pitch,
          speed,
          format
        })
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      setBatchJobs(prev => {
        const newJobs = [...prev];
        newJobs[index] = { ...newJobs[index], status: 'done', url };
        return newJobs;
      });
    } catch (err: any) {
      setBatchJobs(prev => {
        const newJobs = [...prev];
        newJobs[index] = { ...newJobs[index], status: 'error', error: err.message };
        return newJobs;
      });
    }
  };

  const processAllBatch = async () => {
    // Process 2 at a time globally to avoid overwhelming server completely,
    // though for simple sequential, let's just do them one by one.
    for (let i = 0; i < batchJobs.length; i++) {
        await processBatchItem(i);
    }
  };
  
  const removeBatchJob = (index: number) => {
    setBatchJobs(prev => prev.filter((_, i) => i !== index));
  }

  return (
    <div className="min-h-screen bg-[#07080A] text-slate-300 font-sans selection:bg-cyan-500/50 selection:text-white">
      {/* Header */}
      <header className="fixed top-0 inset-x-0 h-16 border-b border-white/10 bg-[#0A0C10] z-50 flex items-center px-8">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-cyan-500 rounded-sm flex items-center justify-center shadow-[0_0_15px_rgba(6,182,212,0.5)]">
            <div className="w-1 h-4 bg-black rounded-full"></div>
          </div>
          <h1 className="text-xl font-bold tracking-tighter text-white uppercase">VocalSynth <span className="text-cyan-400 font-normal">Pro</span></h1>
        </div>
      </header>

      {/* Main Layout */}
      <main className="pt-24 pb-20 max-w-7xl mx-auto px-8 grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-8">
        
        {/* Left Column: Content Area */}
        <div className="flex flex-col gap-6">
          
          {globalError && (
             <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-xl shadow-sm text-sm flex gap-3">
               <div className="mt-0.5"><Settings size={18} /></div>
               <div className="w-full">
                  <p className="font-bold tracking-wider uppercase text-[10px]">Setup Required</p>
                  <p className="mt-1 break-words">
                    {globalError.split(/(https?:\/\/[^\s]+)/g).map((part, i) => 
                      /(https?:\/\/[^\s]+)/g.test(part) ? (
                        <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline text-red-300 hover:text-red-200 break-all">
                          {part}
                        </a>
                      ) : (
                        <span key={i}>{part}</span>
                      )
                    )}
                  </p>
                </div>
             </div>
          )}

          {/* Mode Switcher */}
          <div className="flex bg-white/5 p-1 rounded border border-white/10 self-start">
            <button 
              onClick={() => setMode('single')}
              className={`px-5 py-2 text-[10px] uppercase font-bold tracking-widest rounded transition-all ${mode === 'single' ? 'bg-cyan-500/10 border border-cyan-500/30 text-cyan-400' : 'text-slate-500 border border-transparent hover:text-white'}`}
            >
              Single Synthesis
            </button>
            <button 
              onClick={() => setMode('batch')}
              className={`px-5 py-2 text-[10px] uppercase font-bold tracking-widest rounded transition-all ${mode === 'batch' ? 'bg-cyan-500/10 border border-cyan-500/30 text-cyan-400' : 'text-slate-500 border border-transparent hover:text-white'}`}
            >
              Batch Mode
            </button>
          </div>

          <AnimatePresence mode="wait">
            {mode === 'single' ? (
              <motion.div 
                key="single"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col gap-4"
              >
                <div className="relative group flex flex-col flex-1">
                  <div className="absolute inset-0 bg-cyan-500/5 blur-xl group-focus-within:bg-cyan-500/10 transition-all pointer-events-none rounded-lg"></div>
                  <div className="relative flex flex-col h-full bg-[#0E1116] border border-white/10 rounded-lg overflow-hidden shadow-inner">
                    <div className="flex items-center justify-between px-6 pt-6 pb-2">
                       <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Enter text to synthesize (supports &gt;5min formats)</span>
                       <span className="text-[10px] text-cyan-400 uppercase tracking-widest">{singleText.length} chars</span>
                    </div>
                    <textarea 
                      value={singleText}
                      onChange={(e) => setSingleText(e.target.value)}
                      placeholder="Hello, welcome to my podcast..."
                      className="w-full h-80 px-6 pb-6 outline-none bg-transparent resize-none font-serif text-lg leading-relaxed text-slate-200 focus:outline-none focus:border-cyan-500/50 disabled:opacity-50"
                      disabled={isGenerating}
                    />
                  </div>
                </div>

                {audioUrl && (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
                    className="bg-[#151921] border border-white/10 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xl relative overflow-hidden"
                  >
                    <div className="absolute inset-0 bg-cyan-500/5 pointer-events-none"></div>
                    <div className="flex items-center gap-4 relative">
                      <button 
                        onClick={() => {
                          if (audioRef.current) {
                            audioRef.current.paused ? audioRef.current.play() : audioRef.current.pause();
                          }
                        }}
                        className="w-12 h-12 bg-cyan-500 hover:bg-cyan-400 rounded-lg flex items-center justify-center transition-colors text-black shadow-[0_0_15px_rgba(6,182,212,0.5)] cursor-pointer"
                      >
                        <Play size={20} className="ml-1" />
                      </button>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-widest text-white">Audio Generated</div>
                        <div className="text-cyan-400 text-[10px] uppercase opacity-80 mt-0.5">Format: {format.toUpperCase()} &bull; Ready to download</div>
                      </div>
                    </div>
                    
                    <audio ref={audioRef} src={audioUrl} className="hidden" onEnded={() => { /* Could reset play button state here */ }} />
                    
                    <div className="flex items-center gap-3 w-full sm:w-auto relative z-10">
                       <audio src={audioUrl} controls className="h-10 w-full sm:w-48 invert grayscale contrast-200" />
                       <a 
                        href={audioUrl} 
                        download={`synthesis.${format}`}
                        className="px-4 py-2.5 bg-white/5 border border-white/10 text-slate-300 font-bold uppercase tracking-tighter rounded hover:bg-white/10 transition-colors flex items-center gap-2 shrink-0 text-xs shadow-sm"
                      >
                        <Download size={16} /> Save
                      </a>
                    </div>
                  </motion.div>
                )}

                <button 
                  onClick={handleGenerateSingle}
                  disabled={isGenerating || !singleText.trim()}
                  className="w-full py-4 bg-white text-black rounded font-black uppercase tracking-[0.3em] hover:bg-cyan-400 disabled:bg-white/20 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors shadow-[0_0_30px_rgba(255,255,255,0.1)] flex justify-center items-center gap-2 mt-2"
                >
                  {isGenerating ? (
                    <><RefreshCw size={18} className="animate-spin text-cyan-600" /> Synthesizing audio...</>
                  ) : (
                    <><Play size={18} /> Generate Audio</>
                  )}
                </button>
              </motion.div>
            ) : (
              <motion.div 
                key="batch"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col gap-6"
              >
                <div className="bg-[#0E1116] border border-white/10 border-dashed shadow-inner rounded p-10 flex flex-col items-center justify-center text-center relative hover:bg-white/5 transition-colors group">
                  <input 
                    type="file" 
                    multiple 
                    accept=".txt" 
                    onChange={handleFileUpload}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <div className="w-14 h-14 bg-cyan-500/10 text-cyan-400 rounded-sm flex items-center justify-center mb-4 group-hover:shadow-[0_0_15px_rgba(6,182,212,0.5)] transition-shadow">
                    <UploadCloud size={24} />
                  </div>
                  <h3 className="font-bold text-sm uppercase tracking-widest text-white">Upload text files</h3>
                  <p className="text-slate-500 text-[10px] uppercase tracking-wider mt-2 max-w-sm">Drag and drop your .txt files here, or click to browse. We'll queue them for batch conversion.</p>
                </div>

                {batchJobs.length > 0 && (
                  <div className="flex flex-col gap-3">
                    <div className="flex justify-between items-center mb-2">
                       <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Batch Queue ({batchJobs.length})</h3>
                       <button onClick={processAllBatch} className="text-[10px] font-bold uppercase tracking-widest bg-cyan-500 text-black px-4 py-2 rounded shadow-[0_0_15px_rgba(6,182,212,0.5)] hover:bg-cyan-400 transition-colors">
                          Process All
                       </button>
                    </div>
                    {batchJobs.map((job, idx) => (
                      <div key={job.id} className="bg-[#151921] border border-white/10 rounded overflow-hidden flex items-center justify-between shadow-sm relative">
                        {job.status === 'processing' && <div className="absolute left-0 top-0 bottom-0 w-1 bg-cyan-500 shadow-[0_0_8px_rgba(6,182,212,0.8)]"></div>}
                        <div className="flex items-center gap-3 p-4 min-w-0">
                          <div className={`w-10 h-10 rounded flex items-center justify-center shrink-0 ${
                            job.status === 'done' ? 'bg-cyan-500/20 text-cyan-400' :
                            job.status === 'processing' ? 'bg-white/10 text-white' :
                            job.status === 'error' ? 'bg-red-500/20 text-red-400' :
                            'bg-white/5 text-slate-500'
                          }`}>
                            {job.status === 'processing' ? <RefreshCw size={18} className="animate-spin" /> : <FileAudio size={18} />}
                          </div>
                          <div className="truncate">
                            <div className="font-bold text-[10px] uppercase tracking-widest text-slate-300 truncate pr-4">{job.filename || `Snippet ${idx + 1}`}</div>
                            <div className="text-xs font-serif text-slate-500 mt-1">{job.text.substring(0, 40)}...</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 p-4">
                           {job.status === 'done' && job.url ? (
                              <a href={job.url} download={job.filename} className="text-[10px] font-bold uppercase tracking-widest text-cyan-400 px-3 py-1.5 hover:bg-cyan-500/10 rounded transition-colors flex items-center gap-1.5">
                                <Download size={14}/> Download
                              </a>
                           ) : job.status === 'error' ? (
                              <span className="text-red-400 text-[10px] uppercase tracking-widest font-bold max-w-[120px] truncate" title={job.error}>{job.error}</span>
                           ) : job.status === 'idle' ? (
                              <button onClick={() => processBatchItem(idx)} className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-3 py-1.5 hover:bg-white/10 rounded transition-colors border border-transparent hover:border-white/10">
                                Synthesize
                              </button>
                           ) : null}
                           <button onClick={() => removeBatchJob(idx)} className="text-slate-600 hover:text-red-400 p-1.5 transition-colors pl-4 border-l border-white/5 ml-2">
                             <Trash2 size={16}/>
                           </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Settings Panel */}
        <aside className="w-full lg:w-[380px] border border-white/10 bg-[#0A0C10] p-8 flex flex-col gap-8 shadow-2xl self-start sticky top-24 rounded-lg">
          <div>
            <label className="text-[10px] uppercase tracking-widest text-slate-500 block mb-4 font-bold">Voice Architecture</label>
            <div className="space-y-4">
              {/* Language Selection */}
              <div className="relative">
                <select 
                  value={selectedLanguage}
                  onChange={(e) => {
                    setSelectedLanguage(e.target.value);
                    const firstVoice = voices.find(v => v.languageCodes.includes(e.target.value))?.name || '';
                    setSelectedVoice(firstVoice);
                  }}
                  className="w-full bg-[#151921] border border-white/10 p-3 rounded text-sm text-white appearance-none focus:outline-none focus:border-cyan-500 shadow-sm"
                >
                  {languages.map(lang => (
                    <option key={lang} value={lang}>{lang}</option>
                  ))}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500 text-xs">▼</div>
              </div>

              {/* Voice Selection */}
              <div className="relative">
                <select 
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  className="w-full bg-[#151921] border border-white/10 p-3 rounded text-sm text-white appearance-none focus:outline-none focus:border-cyan-500 shadow-sm"
                >
                  {availableVoices.map(voice => (
                    <option key={voice.name} value={voice.name}>
                      {voice.name.replace(selectedLanguage + '-', '')} ({voice.ssmlGender})
                    </option>
                  ))}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500 text-xs">▼</div>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            {/* Pitch Slider */}
            <div className="space-y-3">
              <div className="flex justify-between text-[10px] uppercase tracking-wider">
                <span className="text-slate-500 font-bold">Pitch modulation</span>
                <span className="text-cyan-400 font-bold">{pitch > 0 ? '+' : ''}{pitch.toFixed(1)}Hz</span>
              </div>
              <input 
                type="range" 
                min="-20" max="20" step="0.1" 
                value={pitch} onChange={(e) => setPitch(parseFloat(e.target.value))}
                className="w-full accent-cyan-500 h-1 bg-white/10 rounded-full appearance-none flex shadow-[0_0_8px_rgba(6,182,212,0.3)] hover:shadow-[0_0_8px_rgba(6,182,212,0.8)] transition-shadow"
              />
            </div>

            {/* Speed Slider */}
            <div className="space-y-3">
              <div className="flex justify-between text-[10px] uppercase tracking-wider">
                <span className="text-slate-500 font-bold">Synthesis Speed</span>
                <span className="text-cyan-400 font-bold">{speed.toFixed(2)}x</span>
              </div>
              <input 
                type="range" 
                min="0.25" max="4.0" step="0.05" 
                value={speed} onChange={(e) => setSpeed(parseFloat(e.target.value))}
                className="w-full accent-cyan-500 h-1 bg-white/10 rounded-full appearance-none flex shadow-[0_0_8px_rgba(6,182,212,0.3)] hover:shadow-[0_0_8px_rgba(6,182,212,0.8)] transition-shadow"
              />
            </div>
          </div>

          <div>
             <label className="text-[10px] uppercase tracking-widest text-slate-500 block mb-4 font-bold">Output Encoding</label>
             <div className="flex gap-2">
                <button 
                  onClick={() => setFormat('mp3')}
                  className={`flex-1 py-2 rounded text-[10px] font-bold uppercase tracking-[0.1em] transition-colors ${
                    format === 'mp3' ? 'bg-cyan-500 text-black shadow-[0_0_15px_rgba(6,182,212,0.3)]' : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  MP3
                </button>
                <button 
                  onClick={() => setFormat('wav')}
                  className={`flex-1 py-2 rounded text-[10px] font-bold uppercase tracking-[0.1em] transition-colors ${
                    format === 'wav' ? 'bg-cyan-500 text-black shadow-[0_0_15px_rgba(6,182,212,0.3)]' : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  WAV (Lossless)
                </button>
             </div>
          </div>

        </aside>
      </main>
    </div>
  );
}

