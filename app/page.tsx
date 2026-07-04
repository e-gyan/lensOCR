'use client';

import { useEffect, useState } from 'react';
import { db, Document, PageData } from '@/lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDropzone } from 'react-dropzone';
import { FileText, UploadCloud, Search, ArrowRight, Loader2, Tag, Trash2, Edit3, X, Save, Filter } from 'lucide-react';
import Link from 'next/link';

function highlightText(text: string, query: string) {
  if (!query) return <span>{text}</span>;
  const parts = text.split(new RegExp(`(${query})`, 'gi'));
  return (
    <span>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <mark key={i} className="bg-yellow-200 text-slate-900 rounded-sm px-0.5">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </span>
  );
}

export default function HomePage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ page: PageData, doc: Document }[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterTag, setFilterTag] = useState('');
  const [editingDocId, setEditingDocId] = useState<number | null>(null);
  const [editCategory, setEditCategory] = useState('');
  const [editTags, setEditTags] = useState('');

  const documents = useLiveQuery(() => db.documents.orderBy('uploadedAt').reverse().toArray());
  const allPages = useLiveQuery(() => db.pages.toArray());

  const onDrop = async (acceptedFiles: File[]) => {
    for (const file of acceptedFiles) {
      if (file.type === 'application/pdf') {
        const arrayBuffer = await file.arrayBuffer();
        await db.documents.add({
          filename: file.name,
          uploadedAt: Date.now(),
          fileData: arrayBuffer,
          tags: [],
          category: 'Uncategorized'
        });
      }
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'] }
  });

  useEffect(() => {
    const performSearch = async () => {
      if (!searchQuery.trim()) {
        setSearchResults([]);
        return;
      }
      setIsSearching(true);
      try {
        const query = searchQuery.toLowerCase();
        
        // Fetch all matching pages and their docs
        const matchingPages = await db.pages.filter(p => p.text.toLowerCase().includes(query)).toArray();
        const docIds = [...new Set(matchingPages.map(p => p.docId))];
        const docs = await db.documents.where('id').anyOf(docIds).toArray();
        
        const results = matchingPages.map(page => ({
          page,
          doc: docs.find(d => d.id === page.docId)!
        })).filter(r => r.doc); // Ensure doc exists

        setSearchResults(results);
      } finally {
        setIsSearching(false);
      }
    };

    const timer = setTimeout(performSearch, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleDelete = async (e: React.MouseEvent, docId: number) => {
    e.preventDefault();
    if (confirm('Are you sure you want to delete this document?')) {
      await db.documents.delete(docId);
      const docPages = await db.pages.where('docId').equals(docId).toArray();
      await db.pages.bulkDelete(docPages.map(p => p.id!));
    }
  };

  const openEditModal = (e: React.MouseEvent, doc: Document) => {
    e.preventDefault();
    setEditingDocId(doc.id!);
    setEditCategory(doc.category || '');
    setEditTags((doc.tags || []).join(', '));
  };

  const saveMetadata = async () => {
    if (editingDocId) {
      await db.documents.update(editingDocId, {
        category: editCategory.trim(),
        tags: editTags.split(',').map(t => t.trim()).filter(Boolean),
        editedAt: Date.now()
      });
      setEditingDocId(null);
    }
  };

  const filteredDocuments = documents?.filter(doc => {
    if (filterCategory && doc.category !== filterCategory) return false;
    if (filterTag && !(doc.tags || []).includes(filterTag)) return false;
    return true;
  }) || [];

  const uniqueCategories = Array.from(new Set(documents?.map(d => d.category).filter(Boolean) as string[]));
  const uniqueTags = Array.from(new Set(documents?.flatMap(d => d.tags || [])));

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 pb-20">
      <div className="max-w-4xl mx-auto px-4 pt-12 md:pt-20">
        
        <header className="mb-12 text-center space-y-4">
          <div className="inline-flex items-center justify-center p-4 bg-indigo-100 rounded-full mb-4">
            <FileText className="w-8 h-8 text-indigo-600" />
          </div>
          <h1 className="text-4xl md:text-5xl font-semibold tracking-tight">Lens OCR</h1>
          <p className="text-slate-500 text-lg max-w-xl mx-auto">
            Extract, index, and instantly search text across all your local PDF documents using on-device processing and AI OCR.
          </p>
        </header>

        {/* Search Bar */}
        <div className="relative mb-12 shadow-sm rounded-2xl bg-white border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500 transition-all">
          <div className="flex items-center px-4 py-3">
            <Search className="w-6 h-6 text-slate-400 mr-3 shrink-0" />
            <input 
              type="text" 
              placeholder="Search across all indexed documents..." 
              className="w-full bg-transparent border-none outline-none text-lg text-slate-800 placeholder-slate-400"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {isSearching && <Loader2 className="w-5 h-5 animate-spin text-slate-400 shrink-0" />}
          </div>
        </div>

        {/* Search Results */}
        {searchQuery.trim() !== '' && (
          <section className="mb-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h2 className="text-xl font-medium mb-4 flex items-center">
              Search Results
              <span className="ml-3 px-2 py-0.5 bg-slate-200 text-slate-600 text-sm rounded-full">
                {searchResults.length}
              </span>
            </h2>
            
            {searchResults.length === 0 && !isSearching ? (
              <div className="bg-white p-8 rounded-3xl border border-slate-200 text-center text-slate-500">
                No matching text found in any processed documents.
              </div>
            ) : (
              <div className="space-y-4">
                {searchResults.map((result, idx) => (
                  <Link 
                    key={idx} 
                    href={`/doc/${result.doc.id}#page-${result.page.pageNumber}`}
                    className="block bg-white p-6 rounded-3xl border border-slate-200 hover:shadow-md transition-shadow group"
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center text-indigo-600 font-medium">
                        <FileText className="w-4 h-4 mr-2" />
                        {result.doc.filename}
                      </div>
                      <span className="text-sm text-slate-400 bg-slate-100 px-2 py-1 rounded-md">Page {result.page.pageNumber}</span>
                    </div>
                    <p className="text-slate-600 line-clamp-3 leading-relaxed">
                      {highlightText(result.page.text, searchQuery)}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Documents Library */}
        {searchQuery.trim() === '' && (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100 fill-mode-both">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-medium tracking-tight">Your Library</h2>
              <span className="text-sm font-medium text-slate-500 bg-slate-200 px-3 py-1 rounded-full">
                {filteredDocuments.length} Docs
              </span>
            </div>

            {/* Filter Bar */}
            {(uniqueCategories.length > 0 || uniqueTags.length > 0) && (
              <div className="flex flex-wrap items-center gap-3 mb-6 bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
                <Filter className="w-4 h-4 text-slate-400 ml-1" />
                <span className="text-sm font-medium text-slate-500">Filter by:</span>
                
                {uniqueCategories.length > 0 && (
                  <select 
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="text-sm border-none bg-slate-50 hover:bg-slate-100 px-3 py-1.5 rounded-lg text-slate-700 outline-none cursor-pointer transition-colors focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">All Categories</option>
                    {uniqueCategories.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                )}
                
                {uniqueTags.length > 0 && (
                  <select 
                    value={filterTag}
                    onChange={(e) => setFilterTag(e.target.value)}
                    className="text-sm border-none bg-slate-50 hover:bg-slate-100 px-3 py-1.5 rounded-lg text-slate-700 outline-none cursor-pointer transition-colors focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">All Tags</option>
                    {uniqueTags.map(tag => (
                      <option key={tag} value={tag}>{tag}</option>
                    ))}
                  </select>
                )}
                
                {(filterCategory || filterTag) && (
                  <button 
                    onClick={() => { setFilterCategory(''); setFilterTag(''); }}
                    className="ml-auto text-xs font-medium text-indigo-600 hover:text-indigo-800 transition-colors px-2 py-1"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            )}
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
              {filteredDocuments.map(doc => {
                const docPages = allPages?.filter(p => p.docId === doc.id) || [];
                const extractedPercentage = doc.pageCount ? Math.round((docPages.length / doc.pageCount) * 100) : 0;
                
                return (
                  <Link 
                    key={doc.id} 
                    href={`/doc/${doc.id}`}
                    className="group flex flex-col justify-between bg-white p-6 rounded-3xl border border-slate-200 hover:shadow-md transition-all hover:border-indigo-300 relative"
                  >
                    <button 
                      onClick={(e) => handleDelete(e, doc.id!)}
                      className="absolute top-4 right-4 p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors opacity-0 group-hover:opacity-100 z-10"
                      title="Delete document"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    
                    <button 
                      onClick={(e) => openEditModal(e, doc)}
                      className="absolute top-4 right-12 p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-full transition-colors opacity-0 group-hover:opacity-100 z-10"
                      title="Edit categories & tags"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <div className="flex items-start space-x-4 mb-4">
                      <div className="p-3 bg-slate-50 rounded-2xl group-hover:bg-indigo-50 transition-colors">
                        <FileText className="w-8 h-8 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                      </div>
                      <div className="flex-1 min-w-0 pr-8">
                        <h3 className="font-medium text-lg text-slate-900 truncate mb-1" title={doc.filename}>{doc.filename}</h3>
                        <p className="text-xs text-slate-500 space-y-1">
                          <span className="block">Added {new Date(doc.uploadedAt).toLocaleDateString()}</span>
                          {doc.editedAt && <span className="block">Edited {new Date(doc.editedAt).toLocaleDateString()}</span>}
                        </p>
                        {doc.category && (
                          <div className="mt-2 inline-flex items-center text-xs font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                            {doc.category}
                          </div>
                        )}
                        {doc.tags && doc.tags.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {doc.tags.map(tag => (
                              <span key={tag} className="inline-flex items-center text-[10px] font-medium text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                                <Tag className="w-3 h-3 mr-1" />
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <div className="space-y-2 mt-auto pt-4 border-t border-slate-100">
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span className="text-slate-500">Extraction Progress</span>
                        <span className={extractedPercentage === 100 ? 'text-emerald-600' : 'text-indigo-600'}>
                          {extractedPercentage}% ({docPages.length}/{doc.pageCount || '?'})
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div 
                          className={`h-full rounded-full transition-all duration-500 ${extractedPercentage === 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`} 
                          style={{ width: `${Math.max(0, Math.min(100, extractedPercentage))}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                );
              })}
              
              {/* Dropzone / Upload button inline */}
              <div 
                {...getRootProps()} 
                className={`flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-3xl cursor-pointer transition-colors text-center ${isDragActive ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-400'}`}
              >
                <input {...getInputProps()} />
                <div className="p-3 bg-white rounded-full shadow-sm mb-3">
                  <UploadCloud className="w-6 h-6 text-slate-500" />
                </div>
                <p className="font-medium text-slate-700">Import new PDF</p>
                <p className="text-sm text-slate-500 mt-1">Drag & drop or click to browse</p>
              </div>
            </div>
          </section>
        )}
      </div>
      {editingDocId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-xl border border-slate-200">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-medium tracking-tight">Edit Metadata</h3>
              <button 
                onClick={() => setEditingDocId(null)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                <input 
                  type="text" 
                  value={editCategory} 
                  onChange={e => setEditCategory(e.target.value)} 
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none" 
                  placeholder="e.g. Invoices" 
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Tags (comma separated)</label>
                <input 
                  type="text" 
                  value={editTags} 
                  onChange={e => setEditTags(e.target.value)} 
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none" 
                  placeholder="e.g. urgent, 2024, tax" 
                />
              </div>
            </div>
            
            <div className="flex justify-end space-x-3">
              <button 
                onClick={() => setEditingDocId(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={saveMetadata}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-full shadow-sm transition-colors flex items-center"
              >
                <Save className="w-4 h-4 mr-2" /> Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
