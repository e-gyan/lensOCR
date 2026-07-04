'use client';

import { useEffect, useState, useRef } from 'react';
import { db, Document, PageData } from '@/lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import * as pdfjsLib from 'pdfjs-dist';
import { ArrowLeft, Loader2, Sparkles, Layers, Download, Play, Pause, Square, Save, Edit3, Tag as TagIcon, X, Bold, Italic, Highlighter } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import Link from 'next/link';
import jsPDF from 'jspdf';

// Configure the worker for pdfjs-dist
pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

interface DocumentViewerProps {
  docId: number;
}

export default function DocumentViewer({ docId }: DocumentViewerProps) {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Extraction state
  const [extractionStatus, setExtractionStatus] = useState<'idle' | 'running' | 'paused'>('idle');
  const statusRef = useRef(extractionStatus);
  const [extractionProgress, setExtractionProgress] = useState(0);
  const [targetPagesStr, setTargetPagesStr] = useState('');

  // Metadata Edit state
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState('');
  const [notes, setNotes] = useState('');

  const dbDocument = useLiveQuery(() => db.documents.get(docId), [docId]);
  const pagesData = useLiveQuery(() => db.pages.where('docId').equals(docId).toArray(), [docId]);

  useEffect(() => {
    statusRef.current = extractionStatus;
  }, [extractionStatus]);

  useEffect(() => {
    if (!dbDocument) return;

    const loadPdf = async () => {
      try {
        const loadingTask = pdfjsLib.getDocument({ data: dbDocument.fileData });
        const pdf = await loadingTask.promise;
        setPdfDoc(pdf);
        
        if (!dbDocument.pageCount) {
          await db.documents.update(docId, { pageCount: pdf.numPages });
        }
      } catch (err: any) {
        console.error('Error loading PDF:', err);
        setError('Failed to parse PDF document.');
      }
    };
    loadPdf();
  }, [dbDocument, docId]);

  const saveMetadata = async () => {
    await db.documents.update(docId, {
      category: category.trim(),
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
      notes: notes,
      editedAt: Date.now()
    });
    setIsEditingMeta(false);
  };

  const getTargetPages = () => {
    if (!pdfDoc) return [];
    if (!targetPagesStr.trim()) {
      return Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1);
    }
    const pages = new Set<number>();
    const parts = targetPagesStr.split(',');
    for (const part of parts) {
      if (part.includes('-')) {
        const [start, end] = part.split('-').map(Number);
        if (!isNaN(start) && !isNaN(end)) {
          for (let i = start; i <= end; i++) pages.add(i);
        }
      } else {
        const p = Number(part);
        if (!isNaN(p)) pages.add(p);
      }
    }
    return Array.from(pages).filter(p => p >= 1 && p <= pdfDoc.numPages);
  };

  const runExtraction = async () => {
    if (!pdfDoc) return;
    setExtractionStatus('running');
    
    try {
      const extractedPageNums = new Set(pagesData?.map(p => p.pageNumber) || []);
      const targetPages = getTargetPages().filter(p => !extractedPageNums.has(p));
      
      for (let i = 0; i < targetPages.length; i++) {
        if ((statusRef.current as string) === 'idle') break; // stopped
        while ((statusRef.current as string) === 'paused') {
          await new Promise(r => setTimeout(r, 1000));
          if ((statusRef.current as string) === 'idle') break;
        }
        if ((statusRef.current as string) === 'idle') break; // check again after pause
        
        const pNum = targetPages[i];
        setExtractionProgress(pNum);

        try {
          const page = await pdfDoc.getPage(pNum);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (!context) continue;
          
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          
          await page.render({ canvasContext: context, viewport } as any).promise;
          const imageBase64 = canvas.toDataURL('image/png');
          
          const res = await fetch('/api/ocr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageBase64 })
          });
          
          const data = await res.json();
          if (data.text) {
            await db.pages.add({ docId, pageNumber: pNum, text: data.text });
          } else if (data.error) {
             console.error('API Error:', data.error);
             if (data.error.code === 429 || String(data.error).includes('429')) {
               // rate limit, pause and retry
               console.warn("Rate limit hit, waiting 35s...");
               await new Promise(r => setTimeout(r, 35000));
               i--; // retry this page
             }
          }
        } catch (err) {
          console.error(`Failed on page ${pNum}`, err);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (statusRef.current !== 'paused') {
        setExtractionStatus('idle');
        setExtractionProgress(0);
      }
    }
  };

  const exportMarkdown = () => {
    if (!pagesData || pagesData.length === 0) return;
    const sortedPages = [...pagesData].sort((a, b) => a.pageNumber - b.pageNumber);
    let mdContent = `# ${dbDocument?.filename}\n\n`;
    sortedPages.forEach(page => {
      mdContent += `## Page ${page.pageNumber}\n\n${page.text || ''}\n\n`;
    });
    const blob = new Blob([mdContent], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dbDocument?.filename.replace('.pdf', '')}_extracted.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!dbDocument) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading document...</div>;
  }

  const isFullyExtracted = pdfDoc && pagesData?.length === pdfDoc.numPages;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="sticky top-0 z-20 bg-white/80 backdrop-blur-md border-b border-slate-200 px-4 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center flex-1 min-w-0">
          <Link href="/" className="mr-4 p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-600">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-xl font-medium tracking-tight truncate text-slate-900" title={dbDocument.filename}>
            {dbDocument.filename}
          </h1>
        </div>
        
        <div className="flex items-center space-x-3 ml-4 shrink-0">
          <div className="hidden sm:flex items-center text-sm text-slate-500 mr-2 bg-slate-100 px-3 py-1.5 rounded-full">
            <Layers className="w-4 h-4 mr-2" />
            {pdfDoc ? `${pdfDoc.numPages} Pages` : 'Loading...'}
          </div>
          
          {pagesData && pagesData.length > 0 && (
            <button onClick={exportMarkdown} className="flex items-center px-4 py-2 rounded-full font-medium transition-all bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 shadow-sm">
              <Download className="w-4 h-4 mr-2" /> Export Markdown
            </button>
          )}

          {!isFullyExtracted && (
            <div className="flex items-center space-x-2">
              <input 
                type="text" 
                placeholder="e.g. 1-5,8" 
                value={targetPagesStr} 
                onChange={(e) => setTargetPagesStr(e.target.value)}
                disabled={extractionStatus !== 'idle'}
                className="px-3 py-2 border border-slate-200 rounded-full text-sm w-24 bg-white disabled:bg-slate-50"
                title="Pages to extract"
              />
              {extractionStatus === 'idle' ? (
                <button 
                  onClick={runExtraction}
                  disabled={!pdfDoc}
                  className="flex items-center px-4 py-2 rounded-full font-medium transition-all bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50"
                >
                  <Play className="w-4 h-4 mr-2" /> Extract
                </button>
              ) : (
                <div className="flex items-center space-x-1">
                  {extractionStatus === 'running' ? (
                    <button onClick={() => setExtractionStatus('paused')} className="p-2 bg-amber-100 text-amber-700 rounded-full hover:bg-amber-200" title="Pause">
                      <Pause className="w-4 h-4" />
                    </button>
                  ) : (
                    <button onClick={() => setExtractionStatus('running')} className="p-2 bg-emerald-100 text-emerald-700 rounded-full hover:bg-emerald-200" title="Resume">
                      <Play className="w-4 h-4" />
                    </button>
                  )}
                  <button onClick={() => setExtractionStatus('idle')} className="p-2 bg-red-100 text-red-700 rounded-full hover:bg-red-200" title="Stop">
                    <Square className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {extractionStatus !== 'idle' && (
        <div className="bg-indigo-50 border-b border-indigo-100 px-4 py-2 flex items-center justify-center text-sm text-indigo-700">
          <Loader2 className="w-4 h-4 animate-spin mr-2" /> 
          {extractionStatus === 'running' ? 'Extracting page' : 'Paused on page'} {extractionProgress}...
        </div>
      )}

      <main className="flex-1 max-w-5xl mx-auto w-full p-4 md:p-8 space-y-8">
        {error && (
          <div className="bg-red-50 text-red-600 p-4 rounded-xl border border-red-100">
            {error}
          </div>
        )}

        {/* Metadata section */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm relative">
          <div className="absolute top-6 right-6">
            {!isEditingMeta ? (
              <button 
                onClick={() => {
                  setCategory(dbDocument.category || '');
                  setTags((dbDocument.tags || []).join(', '));
                  setNotes(dbDocument.notes || '');
                  setIsEditingMeta(true);
                }} 
                className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-full transition-colors"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center space-x-2">
                <button onClick={() => setIsEditingMeta(false)} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors">
                  <X className="w-4 h-4" />
                </button>
                <button onClick={saveMetadata} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors">
                  <Save className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
          
          <h2 className="text-lg font-medium mb-4">Document Details</h2>
          
          {isEditingMeta ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Category</label>
                <input type="text" value={category} onChange={e => setCategory(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" placeholder="e.g. Invoices" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Tags (comma separated)</label>
                <input type="text" value={tags} onChange={e => setTags(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl" placeholder="e.g. urgent, 2024, tax" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Notes</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl h-24" placeholder="Add your personal notes or annotations here..." />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex gap-6">
                <div>
                  <span className="block text-xs font-medium text-slate-500 mb-1">Category</span>
                  <span className="text-sm">{dbDocument.category || 'Uncategorized'}</span>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-500 mb-1">Tags</span>
                  <div className="flex gap-2">
                    {dbDocument.tags && dbDocument.tags.length > 0 ? dbDocument.tags.map(t => (
                      <span key={t} className="inline-flex items-center px-2 py-0.5 bg-indigo-50 text-indigo-700 text-xs font-medium rounded">
                        <TagIcon className="w-3 h-3 mr-1" /> {t}
                      </span>
                    )) : <span className="text-sm text-slate-400">No tags</span>}
                  </div>
                </div>
              </div>
              {dbDocument.notes && (
                <div>
                  <span className="block text-xs font-medium text-slate-500 mb-1">Notes</span>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap">{dbDocument.notes}</p>
                </div>
              )}
            </div>
          )}
        </div>
        
        {pdfDoc && (
          <div className="space-y-12">
            {Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1).map(pageNum => {
              const pageData = pagesData?.find(p => p.pageNumber === pageNum);
              return (
                <PdfPageView 
                  key={pageNum}
                  pdfDoc={pdfDoc}
                  pageNum={pageNum}
                  docId={docId}
                  extractedText={pageData?.text}
                  pageDataId={pageData?.id}
                />
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

interface PdfPageViewProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNum: number;
  docId: number;
  extractedText?: string;
  pageDataId?: number;
}

function PdfPageView({ pdfDoc, pageNum, docId, extractedText, pageDataId }: PdfPageViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [isEditingText, setIsEditingText] = useState(false);
  const [editedText, setEditedText] = useState(extractedText || '');

  // For fixing "Cannot use same canvas..."
  const renderLock = useRef(false);

  useEffect(() => {
    let renderTask: pdfjsLib.RenderTask | null = null;
    let isMounted = true;
    
    const renderPage = async () => {
      if (!canvasRef.current || rendered || renderLock.current) return;
      renderLock.current = true;

      try {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.5 }); 
        const canvas = canvasRef.current;
        if (!canvas) return;
        
        const context = canvas.getContext('2d');
        if (context) {
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          
          renderTask = page.render({ canvasContext: context, viewport } as any);
          await renderTask.promise;
          if (isMounted) setRendered(true);
        }
      } catch (err: any) {
        if (err.name !== 'RenderingCancelledException') {
          console.error(`Error rendering page ${pageNum}:`, err);
        }
      } finally {
        if (isMounted) renderLock.current = false;
      }
    };
    
    renderPage();
    
    return () => {
      isMounted = false;
      if (renderTask) {
        try { renderTask.cancel(); } catch (e) {}
      }
    };
  }, [pdfDoc, pageNum, rendered]);

  const handleExtract = async () => {
    if (!canvasRef.current) return;
    setIsExtracting(true);
    
    try {
      const imageBase64 = canvasRef.current.toDataURL('image/png');
      const res = await fetch('/api/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64 })
      });
      
      const data = await res.json();
      if (data.text) {
        await db.pages.add({ docId, pageNumber: pageNum, text: data.text });
      } else if (data.error) {
         console.error('API Error:', data.error);
         alert(JSON.stringify(data.error));
      }
    } catch (e) {
      console.error('Extraction failed', e);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSaveText = async () => {
    if (pageDataId) {
      await db.pages.update(pageDataId, { text: editedText });
      setIsEditingText(false);
      // update doc edited time
      await db.documents.update(docId, { editedAt: Date.now() });
    }
  };

  const insertFormatting = (prefix: string, suffix: string) => {
    const textarea = document.getElementById(`textarea-${pageNum}`) as HTMLTextAreaElement;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = editedText || "";
    const before = text.substring(0, start);
    const selected = text.substring(start, end);
    const after = text.substring(end);

    const newText = `${before}${prefix}${selected}${suffix}${after}`;
    setEditedText(newText);
    
    // Focus and restore selection
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, end + prefix.length);
    }, 0);
  };

  return (
    <div id={`page-${pageNum}`} className="grid md:grid-cols-2 gap-6 bg-white p-4 rounded-3xl border border-slate-200 shadow-sm scroll-mt-24">
      {/* Left side: Canvas rendering */}
      <div className="flex flex-col space-y-4 bg-slate-50 p-4 rounded-2xl border border-slate-100">
        <div className="flex justify-between items-center px-2">
          <span className="text-sm font-medium text-slate-500 uppercase tracking-wider">Page {pageNum}</span>
          {!extractedText && (
            <button 
              onClick={handleExtract}
              disabled={isExtracting || !rendered}
              className="text-xs font-medium bg-white border border-slate-200 px-3 py-1.5 rounded-full hover:bg-slate-50 text-indigo-600 transition-colors disabled:opacity-50"
            >
              {isExtracting ? 'Extracting...' : 'Extract Text via AI'}
            </button>
          )}
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm bg-white flex justify-center items-center relative min-h-[400px]">
           {!rendered && <Loader2 className="w-6 h-6 animate-spin text-slate-300 absolute" />}
           <canvas ref={canvasRef} className="max-w-full h-auto object-contain block w-full" />
        </div>
      </div>

      {/* Right side: Extracted Text */}
      <div className="flex flex-col space-y-4 p-4 h-full">
        <div className="flex items-center justify-between text-sm font-medium text-slate-400 uppercase tracking-wider h-8">
          <span>Extracted Content</span>
          {extractedText !== undefined && !isEditingText && (
            <button 
              onClick={() => {
                setEditedText(extractedText || '');
                setIsEditingText(true);
              }} 
              className="text-indigo-600 hover:text-indigo-800 transition-colors"
            >
              Edit
            </button>
          )}
          {isEditingText && (
            <div className="flex space-x-2">
              <button onClick={() => setIsEditingText(false)} className="text-slate-500 hover:text-slate-700">Cancel</button>
              <button onClick={handleSaveText} className="text-emerald-600 hover:text-emerald-800">Save</button>
            </div>
          )}
        </div>
        
        <div className="flex-1 bg-white relative flex flex-col">
          {extractedText !== undefined ? (
            isEditingText ? (
              <div className="flex flex-col flex-1 border border-indigo-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500 transition-all min-h-[400px]">
                <div className="flex items-center gap-1 bg-indigo-50/50 p-2 border-b border-indigo-100">
                  <button onClick={() => insertFormatting('**', '**')} className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-colors" title="Bold">
                    <Bold className="w-4 h-4" />
                  </button>
                  <button onClick={() => insertFormatting('*', '*')} className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-colors" title="Italic">
                    <Italic className="w-4 h-4" />
                  </button>
                  <div className="w-px h-4 bg-indigo-200 mx-1"></div>
                  <button onClick={() => insertFormatting('<mark>', '</mark>')} className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-colors" title="Highlight">
                    <Highlighter className="w-4 h-4" />
                  </button>
                </div>
                <textarea 
                  id={`textarea-${pageNum}`}
                  value={editedText}
                  onChange={e => setEditedText(e.target.value)}
                  className="flex-1 w-full p-4 focus:outline-none resize-none bg-white"
                />
              </div>
            ) : (
              <div className="prose prose-slate max-w-none text-slate-700 selection:bg-indigo-100 selection:text-indigo-900 overflow-y-auto max-h-[700px] leading-relaxed pr-2 flex-1 markdown-body prose-mark:bg-yellow-200 prose-mark:text-slate-900 prose-mark:px-1 prose-mark:rounded-sm">
                {extractedText ? (
                  <ReactMarkdown rehypePlugins={[rehypeRaw]}>{extractedText}</ReactMarkdown>
                ) : (
                  <span className="text-slate-400 italic">No text found on this page.</span>
                )}
              </div>
            )
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 min-h-[400px] border-2 border-dashed border-slate-100 rounded-2xl">
              <Sparkles className="w-8 h-8 mb-3 opacity-20" />
              <p className="text-sm">Not extracted yet</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
