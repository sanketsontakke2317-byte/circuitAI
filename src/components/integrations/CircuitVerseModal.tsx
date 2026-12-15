import React, { useEffect, useState } from 'react';
import { Code2, Copy, Check, ExternalLink, Search, X, Cpu } from 'lucide-react';

interface CircuitVerseProject {
  id: string;
  name: string;
  description: string;
  author: string;
  viewCount: number;
  imageUrl?: string;
  projectUrl: string;
  embedUrl: string;
}

interface CircuitVerseModalProps {
  open: boolean;
  onClose: () => void;
}

function parseCircuitVerseInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return trimmed;
  const embedMatch = trimmed.match(/circuitverse\.org\/simulator\/embed\/([a-zA-Z0-9_-]+)/i);
  if (embedMatch?.[1]) return embedMatch[1];
  const projMatch = trimmed.match(/circuitverse\.org\/(?:users\/[^/]+\/)?projects\/([a-zA-Z0-9_-]+)/i);
  if (projMatch?.[1]) return projMatch[1];
  return null;
}

const CircuitVerseModal: React.FC<CircuitVerseModalProps> = ({ open, onClose }) => {
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [projects, setProjects] = useState<CircuitVerseProject[]>([]);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [activeEmbedUrl, setActiveEmbedUrl] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState<string>('CircuitVerse Live Simulator');
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const loadProjects = async (q = '') => {
    setLoading(true);
    setApiError(null);
    try {
      const resp = await fetch(`/api/integrations/circuitverse/projects?q=${encodeURIComponent(q)}`);
      const data = await resp.json();
      if (!resp.ok || !data?.ok) {
        setApiError(data?.error || 'Could not load public projects from CircuitVerse API.');
        setProjects([]);
      } else {
        setProjects(Array.isArray(data.projects) ? data.projects : []);
      }
    } catch {
      setApiError('Unable to reach backend CircuitVerse proxy. You can still paste any CircuitVerse URL or ID above.');
      setProjects([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && projects.length === 0 && !apiError) {
      void loadProjects('');
    }
  }, [open]);

  if (!open) return null;

  const handleLoadFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseCircuitVerseInput(urlInput);
    if (!id) {
      setUrlError('Enter a valid CircuitVerse project URL, embed URL, or numeric project ID.');
      return;
    }
    setUrlError(null);
    setActiveTitle(`CircuitVerse Project #${id}`);
    setActiveEmbedUrl(`https://circuitverse.org/simulator/embed/${encodeURIComponent(id)}`);
  };

  const iframeCode = activeEmbedUrl
    ? `<iframe width="100%" height="480" src="${activeEmbedUrl}" frameborder="0" allowfullscreen></iframe>`
    : '';

  const handleCopySnippet = async () => {
    if (!iframeCode) return;
    try {
      await navigator.clipboard.writeText(iframeCode);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 1800);
    } catch {
      // Clipboard may be blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-[95vw] max-w-7xl h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">CircuitVerse Digital Logic Integration</h2>
              <p className="text-[11px] text-slate-500">
                Browse public CircuitVerse circuits via REST API or embed any project live via HTML5 iFrame
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
            aria-label="Close CircuitVerse modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100 bg-white space-y-2.5">
          <form onSubmit={handleLoadFromUrl} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste CircuitVerse project URL, embed URL, or numeric ID (e.g. https://circuitverse.org/simulator/embed/12345)"
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors shrink-0"
            >
              Load Live iFrame
            </button>
          </form>
          {urlError && <p className="text-[11px] text-red-600">{urlError}</p>}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
          {activeEmbedUrl ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
              <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">{activeTitle}</span>
                  <a
                    href={activeEmbedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-700 hover:underline"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySnippet()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors"
                  >
                    {copiedSnippet ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedSnippet ? 'Copied iFrame' : 'Copy iFrame Code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveEmbedUrl(null)}
                    className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md"
                  >
                    Back to Directory
                  </button>
                </div>
              </div>
              <iframe
                title={activeTitle}
                src={activeEmbedUrl}
                className="w-full h-[58vh] min-h-[460px] border-0 bg-white"
                allowFullScreen
              />
              <div className="px-4 py-2 bg-slate-900 text-slate-200 font-mono text-[10px] flex items-center gap-2 overflow-x-auto">
                <Code2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">{iframeCode}</span>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void loadProjects(searchQuery)}
                    placeholder="Search CircuitVerse public digital circuits (e.g. adder, counter, mux, ALU)..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadProjects(searchQuery)}
                  disabled={loading}
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
                >
                  {loading ? 'Searching...' : 'Search API'}
                </button>
              </div>

              {apiError && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  {apiError}
                </div>
              )}

              {loading ? (
                <div className="py-12 text-center text-xs text-slate-500">Fetching public projects from api.circuitverse.org...</div>
              ) : projects.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No public projects loaded. Paste any CircuitVerse project URL or numeric ID above to launch it directly.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {projects.map((proj) => (
                    <div
                      key={proj.id}
                      className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between hover:border-emerald-400 transition-colors shadow-2xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-bold text-slate-900 line-clamp-1">{proj.name}</h3>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">#{proj.id}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{proj.description}</p>
                      </div>
                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[10px] text-slate-400 truncate max-w-[140px]">by {proj.author}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTitle(proj.name);
                            setActiveEmbedUrl(proj.embedUrl);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-md transition-colors"
                        >
                          Launch Simulator
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CircuitVerseModal;
