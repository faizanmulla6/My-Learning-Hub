import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Filter,
  Globe,
  KeyRound,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Share2,
  Trash2,
  X,
} from 'lucide-react';

interface SiteItem {
  domain: string;
  label: string;
  lang: 'ar' | 'en' | 'custom';
  enabled: boolean;
  custom: boolean;
}

interface ChannelItem {
  id: string;
  label: string;
  enabled: boolean;
  custom: boolean;
}

interface ApiStatus {
  tavily_api_key_set: boolean;
  tavily_api: boolean;
  google_cse_api_key_set: boolean;
  search_engine_id_ar_set: boolean;
  search_engine_id_en_set: boolean;
  youtube_api_key_set: boolean;
  google_cse_ar: boolean;
  google_cse_en: boolean;
  youtube_api: boolean;
}

interface WebResult {
  title: string;
  link: string;
  displayLink: string;
  snippet: string;
}

interface VideoResult {
  video_id: string;
  title: string;
  description?: string;
  channel_title: string;
  channel_id: string;
  published_at: string;
  thumbnail: string;
  url: string;
}

interface ChannelLink {
  id: string;
  label: string;
  search_url: string;
}

const SITE_LANG_LABELS: Record<SiteItem['lang'], string> = {
  ar: 'Arabic',
  en: 'English',
  custom: 'My site',
};

interface Props {
  notify: (msg: string) => void;
}

export function FatwaSearchTab({ notify }: Props) {
  const [mode, setMode] = useState<'web' | 'youtube'>('web');
  const [searchEngine, setSearchEngine] = useState<'auto' | 'tavily' | 'duckduckgo'>('auto');
  const [searchScope, setSearchScope] = useState<'scholars' | 'broad'>('scholars');
  const [lang, setLang] = useState<'all' | 'ar' | 'en' | 'custom'>('all');
  const [sites, setSites] = useState<SiteItem[]>([]);
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [apis, setApis] = useState<ApiStatus>({
    tavily_api_key_set: false,
    tavily_api: false,
    google_cse_api_key_set: false,
    search_engine_id_ar_set: false,
    search_engine_id_en_set: false,
    youtube_api_key_set: false,
    google_cse_ar: false,
    google_cse_en: false,
    youtube_api: false,
  });

  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [resultDomainFilter, setResultDomainFilter] = useState('');
  const [selectedChannel, setSelectedChannel] = useState('');
  const [resultChannelFilter, setResultChannelFilter] = useState('');

  const [query, setQuery] = useState('');
  const [startIndex, setStartIndex] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [engineUsed, setEngineUsed] = useState('');
  const [note, setNote] = useState('');
  const [webItems, setWebItems] = useState<WebResult[]>([]);
  const [googleUrl, setGoogleUrl] = useState('');
  const [ddgUrl, setDdgUrl] = useState('');
  const [videos, setVideos] = useState<VideoResult[]>([]);
  const [channelLinks, setChannelLinks] = useState<ChannelLink[]>([]);
  const [activeVideo, setActiveVideo] = useState<VideoResult | null>(null);
  const [importingVideo, setImportingVideo] = useState(false);

  // Modals
  const [showPicker, setShowPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [showDbManager, setShowDbManager] = useState(false);
  const [dbTab, setDbTab] = useState<'sites' | 'channels'>('sites');
  const [dbFilter, setDbFilter] = useState('');
  const [showApiModal, setShowApiModal] = useState(false);

  // Add / Edit Site form
  const [newDomain, setNewDomain] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newLang, setNewLang] = useState<'custom' | 'ar' | 'en'>('custom');
  const [editingSite, setEditingSite] = useState<string | null>(null);
  const [editSiteDomain, setEditSiteDomain] = useState('');
  const [editSiteLabel, setEditSiteLabel] = useState('');
  const [editSiteLang, setEditSiteLang] = useState<'custom' | 'ar' | 'en'>('ar');

  // Add / Edit Channel form
  const [newChanInput, setNewChanInput] = useState('');
  const [newChanLabel, setNewChanLabel] = useState('');
  const [editingChan, setEditingChan] = useState<string | null>(null);
  const [editChanId, setEditChanId] = useState('');
  const [editChanLabel, setEditChanLabel] = useState('');

  // API keys form
  const [kTavily, setKTavily] = useState('');
  const [kGoogle, setKGoogle] = useState('');
  const [kCxAr, setKCxAr] = useState('');
  const [kCxEn, setKCxEn] = useState('');
  const [kYt, setKYt] = useState('');
  const [savingKeys, setSavingKeys] = useState(false);

  const loadConfig = async () => {
    try {
      const r = await fetch('/api/sources/fatwa/config');
      const d = await r.json();
      setSites(Array.isArray(d.sites) ? d.sites : []);
      setChannels(Array.isArray(d.channels) ? d.channels : []);
      if (d.apis) setApis(d.apis);
    } catch {
      notify('Could not load Fatwa Search database.');
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const enabledSites = useMemo(() => sites.filter((s) => s.enabled !== false), [sites]);
  const enabledChannels = useMemo(() => channels.filter((c) => c.enabled !== false), [channels]);

  const pickerSites = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return enabledSites.filter((s) => {
      if (lang === 'custom' && !s.custom) return false;
      if (lang !== 'all' && lang !== 'custom' && s.lang !== lang) return false;
      if (!q) return true;
      return s.domain.toLowerCase().includes(q) || s.label.toLowerCase().includes(q);
    });
  }, [enabledSites, lang, pickerSearch]);

  const managedSites = useMemo(() => {
    const q = dbFilter.trim().toLowerCase();
    if (!q) return sites;
    return sites.filter((s) => s.domain.toLowerCase().includes(q) || s.label.toLowerCase().includes(q));
  }, [sites, dbFilter]);

  const managedChannels = useMemo(() => {
    const q = dbFilter.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter((c) => c.id.toLowerCase().includes(q) || c.label.toLowerCase().includes(q));
  }, [channels, dbFilter]);

  const filteredWebItems = useMemo(() => {
    if (!resultDomainFilter) return webItems;
    return webItems.filter((it) => it.displayLink.includes(resultDomainFilter));
  }, [webItems, resultDomainFilter]);

  const uniqueResultDomains = useMemo(
    () => Array.from(new Set(webItems.map((i) => i.displayLink).filter(Boolean))),
    [webItems]
  );

  const filteredVideos = useMemo(() => {
    if (!resultChannelFilter) return videos;
    return videos.filter((v) => v.channel_title === resultChannelFilter);
  }, [videos, resultChannelFilter]);

  const uniqueVideoChannels = useMemo(
    () => Array.from(new Set(videos.map((v) => v.channel_title).filter(Boolean))),
    [videos]
  );

  const runWebSearch = async (start = 1) => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setHasSearched(true);
    setStartIndex(start);
    setResultDomainFilter('');
    setNote('');
    try {
      const sp = new URLSearchParams({
        q,
        lang,
        mode: searchScope,
        engine: searchEngine,
        start: String(start),
      });
      if (searchScope === 'scholars' && selectedSites.length > 0) {
        sp.set('sites', selectedSites.join(','));
      }
      const r = await fetch(`/api/sources/fatwa/search?${sp.toString()}`);
      const d = await r.json();
      if (d.google_url) setGoogleUrl(d.google_url);
      if (d.ddg_url) setDdgUrl(d.ddg_url);
      if (!r.ok) throw new Error(d.error || 'Search failed.');
      setWebItems(Array.isArray(d.items) ? d.items : []);
      setEngineUsed(d.engine || '');
      setTotalResults(Number(d.total_results || 0));
      setHasMore(Boolean(d.has_more));
      setNote(d.note || '');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const runYoutubeSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setHasSearched(true);
    setResultChannelFilter('');
    setNote('');
    try {
      const sp = new URLSearchParams({ q, maxResults: '15' });
      if (selectedChannel) sp.set('channel_id', selectedChannel);
      const r = await fetch(`/api/sources/fatwa/youtube?${sp.toString()}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'YouTube search failed.');
      setVideos(Array.isArray(d.videos) ? d.videos : []);
      setChannelLinks(Array.isArray(d.channel_links) ? d.channel_links : []);
      setEngineUsed(d.engine || '');
      setNote(d.note || '');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'web') void runWebSearch(1);
    else void runYoutubeSearch();
  };

  const handleShareQuery = () => {
    const text = googleUrl || `${query.trim()}`;
    navigator.clipboard.writeText(text).then(
      () => notify('Copied search URL to clipboard!'),
      () => notify('Could not copy URL.')
    );
  };

  const handleImportVideo = async (video: VideoResult) => {
    setImportingVideo(true);
    try {
      const r = await fetch('/api/import/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: video.url,
          subject: 'Aqeedah',
          course: video.channel_title || 'Fatwa & Scholar Clips',
          topic: video.title,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Import failed.');
      notify(`Imported "${video.title}" into Lecture Studio!`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setImportingVideo(false);
    }
  };

  // ---- Site CRUD ----
  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await fetch('/api/sources/fatwa/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: newDomain, label: newLabel, lang: newLang }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Add failed.');
      setSites(d.sites || []);
      setNewDomain('');
      setNewLabel('');
      notify(`Added ${d.added.domain}`);
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleSaveSiteEdit = async (oldDomain: string) => {
    try {
      const r = await fetch('/api/sources/fatwa/sites', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          old_domain: oldDomain,
          domain: editSiteDomain,
          label: editSiteLabel,
          lang: editSiteLang,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Update failed.');
      setSites(d.sites || []);
      setEditingSite(null);
      notify(`Updated ${d.updated.domain}`);
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleToggleSiteEnabled = async (site: SiteItem) => {
    const r = await fetch('/api/sources/fatwa/sites', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ old_domain: site.domain, domain: site.domain, enabled: !site.enabled }),
    });
    const d = await r.json();
    if (r.ok) setSites(d.sites || []);
  };

  const handleDeleteSite = async (domain: string) => {
    const r = await fetch(`/api/sources/fatwa/sites?domain=${encodeURIComponent(domain)}`, {
      method: 'DELETE',
    });
    const d = await r.json();
    if (r.ok) {
      setSites(d.sites || []);
      setSelectedSites((prev) => prev.filter((x) => x !== domain));
      notify(`Deleted ${domain} from database.`);
    } else {
      notify(d.error || 'Delete failed.');
    }
  };

  // ---- Channel CRUD ----
  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await fetch('/api/sources/fatwa/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: newChanInput, label: newChanLabel }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Add failed.');
      setChannels(d.channels || []);
      setNewChanInput('');
      setNewChanLabel('');
      notify(`Added channel "${d.added.label}"`);
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleSaveChanEdit = async (oldId: string) => {
    try {
      const r = await fetch('/api/sources/fatwa/channels', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_id: oldId, id: editChanId, label: editChanLabel }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Update failed.');
      setChannels(d.channels || []);
      setEditingChan(null);
      notify('Channel updated.');
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleDeleteChannel = async (id: string) => {
    const r = await fetch(`/api/sources/fatwa/channels?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const d = await r.json();
    if (r.ok) {
      setChannels(d.channels || []);
      if (selectedChannel === id) setSelectedChannel('');
      notify('Deleted channel from database.');
    }
  };

  const handleResetDefaults = async () => {
    if (!window.confirm('Restore all original default scholar sites & channels? (Your custom sites will be kept.)')) return;
    const r = await fetch('/api/sources/fatwa/reset-defaults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keep_custom: true }),
    });
    const d = await r.json();
    if (r.ok) {
      setSites(d.sites || []);
      setChannels(d.channels || []);
      notify('Restored default scholar sites & channels.');
    }
  };

  const handleSaveApiKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKeys(true);
    try {
      const payload: Record<string, string> = {};
      if (kTavily.trim()) payload.tavily_api_key = kTavily.trim();
      if (kGoogle.trim()) payload.google_cse_api_key = kGoogle.trim();
      if (kCxAr.trim()) payload.search_engine_id_ar = kCxAr.trim();
      if (kCxEn.trim()) payload.search_engine_id_en = kCxEn.trim();
      if (kYt.trim()) payload.youtube_api_key = kYt.trim();
      const r = await fetch('/api/sources/fatwa/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not save keys.');
      setApis(d.apis);
      setKTavily('');
      setKGoogle('');
      setKCxAr('');
      setKCxEn('');
      setKYt('');
      setShowApiModal(false);
      notify('API keys saved securely in local database!');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setSavingKeys(false);
    }
  };

  const clearApiKeyField = async (field: string) => {
    const r = await fetch('/api/sources/fatwa/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: '__CLEAR__' }),
    });
    const d = await r.json();
    if (r.ok) {
      setApis(d.apis);
      notify('Key cleared.');
    }
  };

  const currentPage = Math.floor((startIndex - 1) / 10) + 1;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { setMode('web'); setHasSearched(false); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              mode === 'web'
                ? 'border border-blue-200 bg-blue-50 text-blue-700'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Globe className="h-3.5 w-3.5" /> Web search ({enabledSites.length})
          </button>
          <button
            type="button"
            onClick={() => { setMode('youtube'); setHasSearched(false); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              mode === 'youtube'
                ? 'border border-blue-200 bg-blue-50 text-blue-700'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <PlayCircle className="h-3.5 w-3.5" /> YouTube channels ({enabledChannels.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'web' && (
            <select
              value={searchEngine}
              onChange={(e) => setSearchEngine(e.target.value as 'auto' | 'tavily' | 'duckduckgo')}
              aria-label="Web search engine"
              title="Choose Auto (Tavily then DuckDuckGo), Tavily API, or Zero-Key DuckDuckGo"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="auto">
                {apis.tavily_api ? 'Auto (Tavily, then DuckDuckGo)' : 'Auto (DuckDuckGo)'}
              </option>
              <option value="tavily">Tavily API (1,000/mo free)</option>
              <option value="duckduckgo">DuckDuckGo (Zero-Key)</option>
            </select>
          )}
          <button
            type="button"
            onClick={() => { setShowDbManager(true); setDbFilter(''); }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Settings2 className="h-3.5 w-3.5" /> Manage sites &amp; channels
          </button>
          <button
            type="button"
            onClick={() => setShowApiModal(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              apis.tavily_api || apis.youtube_api || apis.google_cse_ar || apis.google_cse_en
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            API keys {apis.tavily_api || apis.youtube_api || apis.google_cse_ar || apis.google_cse_en ? '(Connected)' : '(Setup)'}
          </button>
        </div>
      </div>

      {/* Centered Hero + Pill Search Bar (aramb-dev/fatwa-search style) */}
      <div className={`mx-auto w-full max-w-3xl space-y-3 ${!hasSearched ? 'py-6' : 'pt-1'}`}>
        {!hasSearched && (
          <div className="text-center space-y-1 pb-2">
            <h2
              className="text-2xl font-bold text-slate-900"
              title={
                mode === 'web'
                  ? 'Restricted to your editable database of scholarly websites.'
                  : 'Search verified scholar channels, watch inline or import into Lecture Studio.'
              }
            >
              {mode === 'web' ? 'Fatwa & scholar search' : 'Scholar YouTube search'}
            </h2>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 shadow-sm">
            {mode === 'web' && searchScope === 'scholars' && (
              <button
                type="button"
                onClick={() => setShowPicker(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                {selectedSites.length > 0 ? `${selectedSites.length} sites` : 'Sites'}
              </button>
            )}
            {mode === 'youtube' && (
              <select
                value={selectedChannel}
                onChange={(e) => setSelectedChannel(e.target.value)}
                className="max-w-[175px] shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
              >
                <option value="">All ({enabledChannels.length})</option>
                {enabledChannels.map((ch) => (
                  <option key={ch.id} value={ch.id}>{ch.label}</option>
                ))}
              </select>
            )}
            <input
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'web'
                  ? 'Search rulings / fatwas (e.g. حكم صلاة الوتر or combining prayers)...'
                  : 'Search scholar lectures on YouTube...'
              }
              className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => { setQuery(''); setHasSearched(false); setWebItems([]); setVideos([]); }}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                title="Clear"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Search
            </button>
          </div>

          {mode === 'web' && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {([
                ['all', `All (${enabledSites.length})`],
                ['ar', `Arabic (${enabledSites.filter((s) => s.lang === 'ar').length})`],
                ['en', `English (${enabledSites.filter((s) => s.lang === 'en').length})`],
                ['custom', `My sites (${enabledSites.filter((s) => s.custom).length})`],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => { setLang(id); setSearchScope('scholars'); setSelectedSites([]); }}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    searchScope === 'scholars' && lang === id
                      ? 'border border-blue-200 bg-blue-50 text-blue-700'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSearchScope('broad')}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  searchScope === 'broad'
                    ? 'border border-blue-200 bg-blue-50 text-blue-700'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Broad (all web)
              </button>
              {query && (
                <button
                  type="button"
                  onClick={handleShareQuery}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <Share2 className="h-3 w-3" /> Share
                </button>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Status / External Engine Links */}
      {mode === 'web' && hasSearched && (googleUrl || ddgUrl || note) && (
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
          {engineUsed === 'google_cse' ? (
            <div className="flex flex-wrap gap-x-3 text-slate-600">
              <span>Google Custom Search</span>
              <span className="tabular-nums">~{totalResults.toLocaleString()} results</span>
              <span className="tabular-nums">Page {currentPage}</span>
            </div>
          ) : (
            <span className="text-slate-600">{note}</span>
          )}
          <div className="flex gap-2">
            {googleUrl && (
              <a href={googleUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100">
                Google <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {ddgUrl && (
              <a href={ddgUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100">
                DuckDuckGo <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Web Search Results + Post-Search Domain Filter */}
      {mode === 'web' && webItems.length > 0 && (
        <div className="mx-auto max-w-3xl space-y-3">
          {uniqueResultDomains.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <button
                type="button"
                onClick={() => setResultDomainFilter('')}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  !resultDomainFilter ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
                }`}
              >
                All ({webItems.length})
              </button>
              {uniqueResultDomains.map((dom) => (
                <button
                  key={dom}
                  type="button"
                  onClick={() => setResultDomainFilter(dom)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    resultDomainFilter === dom ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {dom}
                </button>
              ))}
            </div>
          )}

          {filteredWebItems.map((it, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
              <div className="flex items-start justify-between gap-3">
                <a href={it.link} target="_blank" rel="noreferrer" dir="auto" className="text-sm font-bold text-blue-700 hover:underline">
                  {it.title}
                </a>
                <span className="shrink-0 text-[10px] font-semibold text-slate-500">
                  {it.displayLink}
                </span>
              </div>
              <p dir="auto" className="text-xs leading-relaxed text-slate-600">{it.snippet}</p>
            </div>
          ))}

          {engineUsed === 'google_cse' && (startIndex > 1 || hasMore) && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={startIndex <= 1 || loading}
                onClick={() => void runWebSearch(Math.max(1, startIndex - 10))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <span className="text-xs font-semibold text-slate-500">Page {currentPage}</span>
              <button
                type="button"
                disabled={!hasMore || loading}
                onClick={() => void runWebSearch(startIndex + 10)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* YouTube Results Grid + Channel Filter */}
      {mode === 'youtube' && videos.length > 0 && (
        <div className="space-y-3">
          {uniqueVideoChannels.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <button
                type="button"
                onClick={() => setResultChannelFilter('')}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  !resultChannelFilter ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
                }`}
              >
                All ({videos.length})
              </button>
              {uniqueVideoChannels.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setResultChannelFilter(ch)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    resultChannelFilter === ch ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredVideos.map((v) => (
              <div
                key={v.video_id}
                onClick={() => setActiveVideo(v)}
                className="cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-blue-400"
              >
                {v.thumbnail && (
                  <img src={v.thumbnail} alt={v.title} className="aspect-video w-full object-cover" />
                )}
                <div className="p-3 space-y-1">
                  <div dir="auto" className="line-clamp-2 text-xs font-bold text-slate-900">{v.title}</div>
                  <div className="text-[11px] text-slate-500">{v.channel_title}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'youtube' && channelLinks.length > 0 && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          {note && <p className="text-xs text-slate-500">{note}</p>}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {channelLinks.map((cl) => (
              <a
                key={cl.id}
                href={cl.search_url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-blue-50 hover:text-blue-700"
              >
                <span dir="auto" className="truncate">{cl.label}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- MODAL 1: Site Picker ---------------- */}
      {showPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowPicker(false)}>
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-slate-100 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Select sites ({selectedSites.length} of {enabledSites.length})</h3>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setSelectedSites(pickerSites.map((s) => s.domain))} className="text-xs font-semibold text-blue-600">All</button>
                  <button type="button" onClick={() => setSelectedSites([])} className="text-xs font-semibold text-slate-500">None</button>
                  <button aria-label="Close" type="button" onClick={() => setShowPicker(false)}><X className="h-4 w-4 text-slate-400" /></button>
                </div>
              </div>
              <input
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Filter sites..."
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {pickerSites.map((s) => {
                const checked = selectedSites.includes(s.domain);
                return (
                  <button
                    key={s.domain}
                    type="button"
                    onClick={() =>
                      setSelectedSites((prev) =>
                        prev.includes(s.domain) ? prev.filter((d) => d !== s.domain) : [...prev, s.domain]
                      )
                    }
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div dir="auto" className="truncate text-xs font-semibold text-slate-900">{s.label}</div>
                      {s.label !== s.domain && <div className="truncate text-[10px] text-slate-400">{s.domain}</div>}
                    </div>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'}`}>
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 p-3">
              <button type="button" onClick={() => { setShowPicker(false); setShowDbManager(true); }} className="text-xs font-semibold text-blue-600 hover:underline">
                Edit or delete sites
              </button>
              <button type="button" onClick={() => setShowPicker(false)} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white">Done</button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 2: Full Database Manager (Add / Edit / Delete / Restore) ---------------- */}
      {showDbManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowDbManager(false)}>
          <div className="flex max-h-[86vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Manage search database</h3>
                <p className="text-[11px] text-slate-500">Add, edit, disable, or permanently delete any website or YouTube channel (including defaults).</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => void handleResetDefaults()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
                  <RotateCcw className="h-3 w-3" /> Restore defaults
                </button>
                <button aria-label="Close" type="button" onClick={() => setShowDbManager(false)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setDbTab('sites')} className={`rounded-lg px-3 py-1 text-xs font-semibold ${dbTab === 'sites' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
                  Websites ({sites.length})
                </button>
                <button type="button" onClick={() => setDbTab('channels')} className={`rounded-lg px-3 py-1 text-xs font-semibold ${dbTab === 'channels' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
                  YouTube channels ({channels.length})
                </button>
              </div>
              <input value={dbFilter} onChange={(e) => setDbFilter(e.target.value)} placeholder="Search database..." className="w-48 rounded-lg border border-slate-200 px-2.5 py-1 text-xs" />
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {dbTab === 'sites' ? (
                <>
                  <form onSubmit={handleAddSite} className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-12">
                    <input value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="domain.com" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5" />
                    <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Label (optional)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3" />
                    <select value={newLang} onChange={(e) => setNewLang(e.target.value as 'custom' | 'ar' | 'en')} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2">
                      <option value="custom">My site</option>
                      <option value="ar">Arabic</option>
                      <option value="en">English</option>
                    </select>
                    <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white sm:col-span-2">
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </form>

                  <div>
                    {managedSites.map((s) => (
                      <div key={s.domain} className={`flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-xs ${s.enabled ? '' : 'bg-slate-50 opacity-60'}`}>
                        {editingSite === s.domain ? (
                          <div className="flex flex-1 flex-wrap items-center gap-2">
                            <input value={editSiteDomain} onChange={(e) => setEditSiteDomain(e.target.value)} className="w-40 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <input value={editSiteLabel} onChange={(e) => setEditSiteLabel(e.target.value)} className="w-36 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <select value={editSiteLang} onChange={(e) => setEditSiteLang(e.target.value as 'custom' | 'ar' | 'en')} className="rounded border border-slate-300 px-2 py-1 text-xs">
                              <option value="ar">Arabic</option>
                              <option value="en">English</option>
                              <option value="custom">My site</option>
                            </select>
                            <button type="button" onClick={() => void handleSaveSiteEdit(s.domain)} className="rounded border border-emerald-300 px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-50">Save</button>
                            <button type="button" onClick={() => setEditingSite(null)} className="rounded border px-2 py-1 text-slate-600">Cancel</button>
                          </div>
                        ) : (
                          <>
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <input type="checkbox" checked={s.enabled} onChange={() => void handleToggleSiteEnabled(s)} title="Include in search" />
                              <span dir="auto" className="truncate font-semibold text-slate-900">{s.label}</span>
                              {s.label !== s.domain && <span className="truncate text-slate-400">({s.domain})</span>}
                              <span className="text-[10px] font-semibold text-slate-500">{SITE_LANG_LABELS[s.lang] ?? s.lang}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSite(s.domain);
                                  setEditSiteDomain(s.domain);
                                  setEditSiteLabel(s.label);
                                  setEditSiteLang(s.lang);
                                }}
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700"
                                title="Edit site"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSite(s.domain)}
                                className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                                title="Delete site"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <form onSubmit={handleAddChannel} className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-12">
                    <input value={newChanInput} onChange={(e) => setNewChanInput(e.target.value)} placeholder="Channel ID (UC...) or @handle URL" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5" />
                    <input value={newChanLabel} onChange={(e) => setNewChanLabel(e.target.value)} placeholder="Scholar / channel name" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5" />
                    <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white sm:col-span-2">
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </form>

                  <div>
                    {managedChannels.map((c) => (
                      <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-xs ${c.enabled ? '' : 'bg-slate-50 opacity-60'}`}>
                        {editingChan === c.id ? (
                          <div className="flex flex-1 flex-wrap items-center gap-2">
                            <input value={editChanLabel} onChange={(e) => setEditChanLabel(e.target.value)} className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <input value={editChanId} onChange={(e) => setEditChanId(e.target.value)} className="w-48 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <button type="button" onClick={() => void handleSaveChanEdit(c.id)} className="rounded border border-emerald-300 px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-50">Save</button>
                            <button type="button" onClick={() => setEditingChan(null)} className="rounded border px-2 py-1 text-slate-600">Cancel</button>
                          </div>
                        ) : (
                          <>
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <span dir="auto" className="truncate font-semibold text-slate-900">{c.label}</span>
                              <span className="truncate text-[10px] text-slate-400">{c.id}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button type="button" onClick={() => { setEditingChan(c.id); setEditChanId(c.id); setEditChanLabel(c.label); }} className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700" title="Edit channel">
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => void handleDeleteChannel(c.id)} className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-700" title="Delete channel">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 3: API Keys (Tavily + YouTube + Legacy Google CSE) ---------------- */}
      {showApiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowApiModal(false)}>
          <form onSubmit={handleSaveApiKeys} className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Fatwa search API keys</h3>
              <button aria-label="Close" type="button" onClick={() => setShowApiModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <p className="text-[11px] text-slate-500">
              Stored privately in your local SQLite database (never exposed back to the browser). Leave blank to keep existing saved keys. Zero-key <strong>DuckDuckGo</strong> always works as fallback.
            </p>
            {[
              {
                field: 'tavily_api_key',
                label: 'Tavily API key (recommended, free 1,000/mo)',
                hint: 'No credit card required. Get a free key at app.tavily.com.',
                link: 'https://app.tavily.com',
                set: apis.tavily_api_key_set,
                val: kTavily,
                setter: setKTavily,
              },
              {
                field: 'youtube_api_key',
                label: 'YouTube Data API v3 key',
                hint: 'Enables inline scholar channel video search & Studio import.',
                link: '',
                set: apis.youtube_api_key_set,
                val: kYt,
                setter: setKYt,
              },
            ].map((item) => (
              <div key={item.field} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700">{item.label}</span>
                  {item.set ? (
                    <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
                      Saved
                      <button type="button" onClick={() => void clearApiKeyField(item.field)} className="text-rose-600 hover:underline">Clear</button>
                    </span>
                  ) : (
                    <span className="text-slate-400">Not set</span>
                  )}
                </div>
                <input
                  type="password"
                  value={item.val}
                  onChange={(e) => item.setter(e.target.value)}
                  placeholder={item.set ? '•••••••• (enter new value to replace)' : 'Paste key...'}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <div className="text-[10px] text-slate-500">
                  {item.hint}{' '}
                  {item.link && (
                    <a href={item.link} target="_blank" rel="noreferrer" className="font-semibold text-blue-600 hover:underline">
                      Open Tavily
                    </a>
                  )}
                </div>
              </div>
            ))}

            <details className="rounded-lg bg-slate-50 p-2.5">
              <summary className="cursor-pointer text-[11px] font-semibold text-slate-600">
                Legacy: Google Custom Search (shutting down Jan 1, 2027)
              </summary>
              <div className="mt-2.5 space-y-2.5">
                {[
                  { field: 'google_cse_api_key', label: 'Google Custom Search API key', set: apis.google_cse_api_key_set, val: kGoogle, setter: setKGoogle },
                  { field: 'search_engine_id_ar', label: 'Search engine ID (Arabic / default CX)', set: apis.search_engine_id_ar_set, val: kCxAr, setter: setKCxAr },
                  { field: 'search_engine_id_en', label: 'Search engine ID (English CX)', set: apis.search_engine_id_en_set, val: kCxEn, setter: setKCxEn },
                ].map((item) => (
                  <div key={item.field} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-600">{item.label}</span>
                      {item.set ? (
                        <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
                          Saved
                          <button type="button" onClick={() => void clearApiKeyField(item.field)} className="text-rose-600 hover:underline">Clear</button>
                        </span>
                      ) : (
                        <span className="text-slate-400">Not set</span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={item.val}
                      onChange={(e) => item.setter(e.target.value)}
                      placeholder={item.set ? '•••••••• (enter new value to replace)' : 'Legacy key/ID...'}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            </details>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowApiModal(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600">Cancel</button>
              <button type="submit" disabled={savingKeys} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
                {savingKeys ? 'Saving...' : 'Save keys'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ---------------- MODAL 4: Embedded YouTube Player + Import to Studio ---------------- */}
      {activeVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setActiveVideo(null)}>
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="min-w-0">
                <h3 dir="auto" className="truncate text-sm font-bold text-slate-900">{activeVideo.title}</h3>
                <p className="text-[11px] text-slate-500">{activeVideo.channel_title}</p>
              </div>
              <button aria-label="Close" type="button" onClick={() => setActiveVideo(null)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                title={activeVideo.title}
                src={`https://www.youtube.com/embed/${activeVideo.video_id}?autoplay=1`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full"
              />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 p-3">
              <a href={activeVideo.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                disabled={importingVideo}
                onClick={() => void handleImportVideo(activeVideo)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {importingVideo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Import into Lecture Studio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
