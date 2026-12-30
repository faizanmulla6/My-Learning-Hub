import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  Filter,
  Globe,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Share2,
  Sparkles,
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
  breadcrumb?: string;
  excerpt?: string;
  snippet: string;
  source_label?: string;
  source_lang?: 'ar' | 'en' | 'custom' | string;
  score?: number | null;
  favicon?: string;
}

interface VideoResult {
  video_id: string;
  title: string;
  description?: string;
  channel_title: string;
  channel_label?: string;
  channel_id: string;
  published_at: string;
  thumbnail: string;
  duration?: string;
  view_count?: number | null;
  views_label?: string;
  url: string;
}

interface ChannelLink {
  id: string;
  label: string;
  search_url: string;
}

interface Props {
  notify: (msg: string) => void;
}

function isMostlyAr(s?: string): boolean {
  const t = (s || '').trim();
  if (!t) return false;
  const ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
  const la = (t.match(/[A-Za-z]/g) || []).length;
  return ar > 0 && (la === 0 || ar > la);
}

function renderHighlighted(text: string, query: string) {
  const terms = Array.from(
    new Set(
      query
        .trim()
        .split(/\s+/)
        .map((w) => w.replace(/[^\p{L}\p{N}'’-]/gu, ''))
        .filter((w) => w.length >= 2)
    )
  ).slice(0, 6);
  if (!text || terms.length === 0) return text;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'giu');
  const parts = text.split(re);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="rounded bg-amber-200/75 px-0.5 text-slate-900">
        {part}
      </mark>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    )
  );
}

function scoreBadgeClass(score: number): string {
  if (score >= 70) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (score >= 45) return 'border-blue-200 bg-blue-50 text-blue-700';
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

export function FatwaSearchTab({ notify }: Props) {
  const [mode, setMode] = useState<'web' | 'youtube'>('web');
  const [searchEngine, setSearchEngine] = useState<'auto' | 'tavily' | 'duckduckgo'>('auto');
  const [searchDepth, setSearchDepth] = useState<'basic' | 'advanced'>('basic');
  const [wantAnswer, setWantAnswer] = useState(true);
  const [searchScope, setSearchScope] = useState<'scholars' | 'broad'>('scholars');
  const [lang, setLang] = useState<'all' | 'ar' | 'en' | 'custom'>('all');
  const [viewLayout, setViewLayout] = useState<'list' | 'grouped'>('list');
  const [sortBy, setSortBy] = useState<'diverse' | 'score' | 'site'>('diverse');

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
  const [selectedChannels, setSelectedChannels] = useState<string[]>([]);
  const [ytOrder, setYtOrder] = useState<'relevance' | 'date' | 'viewCount'>('relevance');
  const [ytViewLayout, setYtViewLayout] = useState<'grid' | 'grouped'>('grid');
  const [resultChannelFilter, setResultChannelFilter] = useState('');
  const [ytLinkFilter, setYtLinkFilter] = useState('');
  const [expandedLinks, setExpandedLinks] = useState<Record<string, boolean>>({});
  const [brokenFavicons, setBrokenFavicons] = useState<Record<string, boolean>>({});

  const [query, setQuery] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [startIndex, setStartIndex] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [uniqueSitesCount, setUniqueSitesCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [engineUsed, setEngineUsed] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [note, setNote] = useState('');
  const [webItems, setWebItems] = useState<WebResult[]>([]);
  const [googleUrl, setGoogleUrl] = useState('');
  const [ddgUrl, setDdgUrl] = useState('');
  const [videos, setVideos] = useState<VideoResult[]>([]);
  const [ytUniqueChannels, setYtUniqueChannels] = useState(0);
  const [ytSearchUrl, setYtSearchUrl] = useState('');
  const [channelLinks, setChannelLinks] = useState<ChannelLink[]>([]);
  const [activeVideo, setActiveVideo] = useState<VideoResult | null>(null);
  const [importingVideoId, setImportingVideoId] = useState<string | null>(null);

  // Modals
  const [showPicker, setShowPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [showChannelPicker, setShowChannelPicker] = useState(false);
  const [channelPickerSearch, setChannelPickerSearch] = useState('');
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

  // Domain counts for the organized facet sidebar
  const domainCounts = useMemo(() => {
    const map = new Map<string, { domain: string; label: string; count: number; lang: string }>();
    for (const it of webItems) {
      const prev = map.get(it.displayLink);
      if (prev) prev.count += 1;
      else
        map.set(it.displayLink, {
          domain: it.displayLink,
          label: it.source_label || it.displayLink,
          count: 1,
          lang: it.source_lang || 'en',
        });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
  }, [webItems]);

  // Sorted + domain-filtered items
  const sortedWebItems = useMemo(() => {
    const base = resultDomainFilter
      ? webItems.filter((it) => it.displayLink === resultDomainFilter)
      : [...webItems];
    if (sortBy === 'score') {
      base.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    } else if (sortBy === 'site') {
      base.sort((a, b) => a.displayLink.localeCompare(b.displayLink) || (b.score ?? -1) - (a.score ?? -1));
    }
    return base;
  }, [webItems, resultDomainFilter, sortBy]);

  // Grouped by site structure
  const groupedBySite = useMemo(() => {
    const map = new Map<string, { domain: string; label: string; lang: string; favicon?: string; items: WebResult[] }>();
    for (const it of sortedWebItems) {
      const prev = map.get(it.displayLink);
      if (prev) prev.items.push(it);
      else
        map.set(it.displayLink, {
          domain: it.displayLink,
          label: it.source_label || it.displayLink,
          lang: it.source_lang || 'en',
          favicon: it.favicon,
          items: [it],
        });
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length || a.domain.localeCompare(b.domain));
  }, [sortedWebItems]);

  const pickerChannels = useMemo(() => {
    const q = channelPickerSearch.trim().toLowerCase();
    if (!q) return enabledChannels;
    return enabledChannels.filter((c) => c.label.toLowerCase().includes(q) || c.id.toLowerCase().includes(q));
  }, [enabledChannels, channelPickerSearch]);

  const ytChannelCounts = useMemo(() => {
    const map = new Map<string, { id: string; label: string; count: number }>();
    for (const v of videos) {
      const id = v.channel_id || v.channel_title;
      const label = v.channel_label || v.channel_title || id;
      const prev = map.get(id);
      if (prev) prev.count += 1;
      else map.set(id, { id, label, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [videos]);

  const filteredVideos = useMemo(() => {
    const base = resultChannelFilter
      ? videos.filter((v) => (v.channel_id || v.channel_title) === resultChannelFilter)
      : [...videos];
    if (ytOrder === 'date') {
      base.sort((a, b) => (b.published_at || '').localeCompare(a.published_at || ''));
    } else if (ytOrder === 'viewCount') {
      base.sort((a, b) => (b.view_count ?? -1) - (a.view_count ?? -1));
    }
    return base;
  }, [videos, resultChannelFilter, ytOrder]);

  const groupedVideosByChannel = useMemo(() => {
    const map = new Map<string, { id: string; label: string; subtitle: string; items: VideoResult[] }>();
    for (const v of filteredVideos) {
      const id = v.channel_id || v.channel_title;
      const label = v.channel_label || v.channel_title || id;
      const subtitle = v.channel_title && v.channel_title !== label ? v.channel_title : v.channel_id;
      const prev = map.get(id);
      if (prev) prev.items.push(v);
      else map.set(id, { id, label, subtitle, items: [v] });
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label));
  }, [filteredVideos]);

  const filteredChannelLinks = useMemo(() => {
    const q = ytLinkFilter.trim().toLowerCase();
    if (!q) return channelLinks;
    return channelLinks.filter((cl) => cl.label.toLowerCase().includes(q) || cl.id.toLowerCase().includes(q));
  }, [channelLinks, ytLinkFilter]);

  const runWebSearch = async (start = 1, overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q) return;
    setLoading(true);
    setHasSearched(true);
    setLastQuery(q);
    setStartIndex(start);
    setResultDomainFilter('');
    setExpandedLinks({});
    setAiAnswer('');
    setNote('');
    try {
      const sp = new URLSearchParams({
        q,
        lang,
        mode: searchScope,
        engine: searchEngine,
        depth: searchDepth,
        answer: wantAnswer ? '1' : '0',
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
      setAiAnswer(d.answer || '');
      setTotalResults(Number(d.total_results || 0));
      setUniqueSitesCount(Number(d.unique_sites || 0));
      setHasMore(Boolean(d.has_more));
      setNote(d.note || '');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const runYoutubeSearch = async (overrideOrder?: 'relevance' | 'date' | 'viewCount', overrideChannels?: string[]) => {
    const q = query.trim();
    if (!q) return;
    const orderToUse = overrideOrder ?? ytOrder;
    const channelsToUse = overrideChannels ?? selectedChannels;
    setLoading(true);
    setHasSearched(true);
    setLastQuery(q);
    setResultChannelFilter('');
    setYtLinkFilter('');
    setNote('');
    try {
      const sp = new URLSearchParams({ q, maxResults: '18', order: orderToUse });
      if (channelsToUse.length === 1) sp.set('channel_id', channelsToUse[0]);
      else if (channelsToUse.length > 1) sp.set('channel_ids', channelsToUse.join(','));
      const r = await fetch(`/api/sources/fatwa/youtube?${sp.toString()}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'YouTube search failed.');
      setVideos(Array.isArray(d.videos) ? d.videos : []);
      setYtUniqueChannels(Number(d.unique_channels || 0));
      setChannelLinks(Array.isArray(d.channel_links) ? d.channel_links : []);
      setYtSearchUrl(d.youtube_search_url || '');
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

  const copyText = (text: string, msg: string) => {
    navigator.clipboard.writeText(text).then(
      () => notify(msg),
      () => notify('Could not copy to clipboard.')
    );
  };

  const handleImportVideo = async (video: VideoResult) => {
    setImportingVideoId(video.video_id);
    try {
      const r = await fetch('/api/import/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: video.url,
          subject: 'Aqeedah',
          course: video.channel_title || video.channel_label || 'Fatwa & Scholar Clips',
          topic: video.title,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Import failed.');
      notify(`Imported "${video.title}" into Lecture Studio!`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setImportingVideoId(null);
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
      setSelectedChannels((prev) => prev.filter((x) => x !== id));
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

  const renderFavicon = (item: WebResult) => {
    if (item.favicon && !brokenFavicons[item.displayLink]) {
      return (
        <img
          src={item.favicon}
          alt=""
          onError={() => setBrokenFavicons((prev) => ({ ...prev, [item.displayLink]: true }))}
          className="h-4 w-4 shrink-0 rounded-sm object-contain"
        />
      );
    }
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-slate-100 text-[9px] font-bold uppercase text-slate-500">
        {(item.displayLink || 'S').charAt(0)}
      </span>
    );
  };

  const renderResultCard = (it: WebResult, compact = false) => {
    const expanded = Boolean(expandedLinks[it.link]);
    const hasMoreText = Boolean(it.snippet && it.excerpt && it.snippet.length > it.excerpt.length + 12);
    const titleAr = isMostlyAr(it.title);
    const bodyAr = isMostlyAr(it.snippet || it.excerpt);
    const displayBody = expanded ? it.snippet : it.excerpt || it.snippet;
    const langTag = it.source_lang === 'ar' ? 'AR' : it.source_lang === 'custom' ? 'MY' : 'EN';

    return (
      <article
        key={it.link}
        className={`rounded-xl border border-slate-200 bg-white transition hover:border-blue-300 ${
          compact ? 'p-3.5 space-y-1.5' : 'p-4 space-y-2'
        }`}
      >
        {/* Source Header Row */}
        {!compact && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {renderFavicon(it)}
              <span
                dir={isMostlyAr(it.source_label) ? 'rtl' : 'ltr'}
                className={`truncate font-semibold text-slate-800 ${
                  isMostlyAr(it.source_label) ? 'app-arabic-body !text-xs !leading-normal' : 'app-ref-text text-xs'
                }`}
              >
                {it.source_label || it.displayLink}
              </span>
              <span className="hidden truncate text-[11px] text-slate-400 sm:inline">
                · {it.breadcrumb || it.displayLink}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="app-ref-text rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">
                {langTag}
              </span>
              {typeof it.score === 'number' && (
                <span className={`app-ref-text rounded-full border px-2 py-0.5 text-[10px] font-bold ${scoreBadgeClass(it.score)}`}>
                  {it.score}% match
                </span>
              )}
            </div>
          </div>
        )}

        {/* Title */}
        <div className="flex items-start justify-between gap-2">
          <a
            href={it.link}
            target="_blank"
            rel="noreferrer"
            dir={titleAr ? 'rtl' : 'ltr'}
            lang={titleAr ? 'ar' : undefined}
            className={`font-bold text-blue-700 hover:underline ${
              titleAr ? 'app-arabic-body !text-base !leading-relaxed text-right flex-1' : 'app-body-text text-[15px] leading-snug'
            }`}
          >
            {it.title}
          </a>
          {compact && typeof it.score === 'number' && (
            <span className={`app-ref-text shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${scoreBadgeClass(it.score)}`}>
              {it.score}%
            </span>
          )}
        </div>

        {/* Clean Excerpt (2–3 lines) with Expand toggle */}
        {displayBody && (
          <div className="space-y-1">
            <p
              dir={bodyAr ? 'rtl' : 'ltr'}
              lang={bodyAr ? 'ar' : undefined}
              className={`text-slate-600 ${
                bodyAr
                  ? 'app-arabic-body !text-[0.98rem] !leading-[1.9] text-right'
                  : 'app-body-text text-[13px] leading-relaxed'
              }`}
            >
              {renderHighlighted(displayBody, lastQuery || query)}
            </p>
            {hasMoreText && (
              <button
                type="button"
                onClick={() => setExpandedLinks((prev) => ({ ...prev, [it.link]: !prev[it.link] }))}
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-600 hover:underline"
              >
                {expanded ? (
                  <>Show less <ChevronUp className="h-3 w-3" /></>
                ) : (
                  <>Show full excerpt <ChevronDown className="h-3 w-3" /></>
                )}
              </button>
            )}
          </div>
        )}

        {/* Quick Actions Footer */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <a
            href={it.link}
            target="_blank"
            rel="noreferrer"
            className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-blue-700"
          >
            Open <ExternalLink className="h-3 w-3" />
          </a>
          <button
            type="button"
            onClick={() => copyText(it.link, 'Link copied!')}
            className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <Copy className="h-3 w-3" /> Copy Link
          </button>
          <button
            type="button"
            onClick={() => copyText(`[${it.title}](${it.link}) — ${it.displayLink}`, 'Markdown citation copied!')}
            className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <Copy className="h-3 w-3" /> Cite (MD)
          </button>
        </div>
      </article>
    );
  };

  const renderVideoCard = (v: VideoResult, compact = false) => {
    const titleAr = isMostlyAr(v.title);
    const chName = v.channel_label || v.channel_title;
    const chAr = isMostlyAr(chName);
    const descAr = isMostlyAr(v.description);
    const isImporting = importingVideoId === v.video_id;

    return (
      <article
        key={v.video_id}
        className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-blue-300"
      >
        <button
          type="button"
          onClick={() => setActiveVideo(v)}
          className="relative aspect-video w-full overflow-hidden bg-slate-100 text-left"
          aria-label={`Play ${v.title}`}
        >
          {v.thumbnail ? (
            <img
              src={v.thumbnail}
              alt={v.title}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-400">
              <PlayCircle className="h-10 w-10" />
            </div>
          )}
          <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition group-hover:bg-black/25">
            <span className="flex h-11 w-11 scale-90 items-center justify-center rounded-full bg-black/70 text-white opacity-0 shadow-md transition group-hover:scale-100 group-hover:opacity-100">
              <PlayCircle className="h-6 w-6" />
            </span>
          </div>
          {v.duration && (
            <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
              {v.duration}
            </span>
          )}
        </button>

        <div className="flex flex-1 flex-col justify-between gap-2 p-3">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setActiveVideo(v)}
              dir={titleAr ? 'rtl' : 'ltr'}
              lang={titleAr ? 'ar' : undefined}
              className={`w-full text-left font-bold text-slate-900 hover:text-blue-700 ${
                titleAr
                  ? 'app-arabic-body !text-[0.95rem] !leading-relaxed text-right line-clamp-2'
                  : 'app-body-text text-[13px] leading-snug line-clamp-2'
              }`}
            >
              {renderHighlighted(v.title, lastQuery || query)}
            </button>

            {!compact && (
              <div
                dir={chAr ? 'rtl' : 'ltr'}
                className={`inline-flex max-w-full items-center gap-1 rounded-md bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 ${
                  chAr ? 'app-arabic-body !text-[0.72rem] !leading-normal' : 'app-ref-text'
                }`}
              >
                <span className="truncate">{chName}</span>
              </div>
            )}

            {(v.views_label || v.published_at) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-medium text-slate-500">
                {v.views_label && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Eye className="h-3 w-3 text-slate-400" /> {v.views_label} views
                  </span>
                )}
                {v.published_at && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="h-3 w-3 text-slate-400" /> {v.published_at}
                  </span>
                )}
              </div>
            )}

            {v.description && (
              <p
                dir={descAr ? 'rtl' : 'ltr'}
                lang={descAr ? 'ar' : undefined}
                className={`line-clamp-2 text-slate-500 ${
                  descAr
                    ? 'app-arabic-body !text-[0.82rem] !leading-relaxed text-right'
                    : 'app-body-text text-[11px] leading-relaxed'
                }`}
              >
                {renderHighlighted(v.description, lastQuery || query)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveVideo(v)}
                className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
              >
                <PlayCircle className="h-3.5 w-3.5" /> Watch
              </button>
              <button
                type="button"
                disabled={isImporting}
                onClick={() => void handleImportVideo(v)}
                className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline disabled:opacity-50"
              >
                {isImporting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Import
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(v.url, 'Video link copied!')}
                title="Copy video link"
                className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                <Copy className="h-3 w-3" />
              </button>
              <a
                href={v.url}
                target="_blank"
                rel="noreferrer"
                title="Open on YouTube"
                className="inline-flex items-center text-slate-500 hover:text-blue-700"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      {/* Unified Search Header Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5 shadow-xs">
        {/* Top Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => { setMode('web'); setHasSearched(false); }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'web'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="h-3.5 w-3.5" /> Web ({enabledSites.length})
            </button>
            <button
              type="button"
              onClick={() => { setMode('youtube'); setHasSearched(false); }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'youtube'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PlayCircle className="h-3.5 w-3.5" /> YouTube ({enabledChannels.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDbTab(mode === 'youtube' ? 'channels' : 'sites');
                setShowDbManager(true);
                setDbFilter('');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Settings2 className="h-3.5 w-3.5" /> {mode === 'youtube' ? 'Manage Channels' : 'Manage Sites'}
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
              API Keys {apis.tavily_api || apis.youtube_api || apis.google_cse_ar || apis.google_cse_en ? '(Connected)' : '(Setup)'}
            </button>
          </div>
        </div>

        {/* Hero Title when empty */}
        {!hasSearched && (
          <div className="text-center space-y-1 pt-2 pb-1">
            <h2 className="text-xl font-bold text-slate-900">
              {mode === 'web' ? 'Fatwa & Scholar Search' : 'Scholar YouTube Search'}
            </h2>
            <p className="mx-auto max-w-xl text-xs text-slate-500">
              {mode === 'web'
                ? 'Curated, noise-free search across authentic Salafi websites with quick AI synthesis, relevance scores, site grouping, and instant citation copy.'
                : 'Search videos across verified scholar channels — watch inline or import straight into Lecture Studio.'}
            </p>
          </div>
        )}

        {/* Pill Search Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center gap-2 rounded-full border border-slate-300 bg-slate-50/50 px-2.5 py-1.5 focus-within:border-blue-500 focus-within:bg-white transition">
            {mode === 'web' && searchScope === 'scholars' && (
              <button
                type="button"
                onClick={() => setShowPicker(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                {selectedSites.length > 0 ? `${selectedSites.length} sites` : 'Sites'}
              </button>
            )}
            {mode === 'youtube' && (
              <button
                type="button"
                onClick={() => setShowChannelPicker(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                {selectedChannels.length > 0 ? `${selectedChannels.length} ch` : 'Channels'}
              </button>
            )}
            <input
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'web'
                  ? 'Search rulings / fatwas (e.g. talaq, combining prayers, حكم صلاة الوتر)...'
                  : 'Search scholar lectures on YouTube (e.g. tawheed, salah, الطلاق)...'
              }
              className="min-w-0 flex-1 bg-transparent px-2 text-sm text-slate-900 outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setHasSearched(false);
                  setWebItems([]);
                  setAiAnswer('');
                  setVideos([]);
                  setChannelLinks([]);
                  setYtSearchUrl('');
                  setYtUniqueChannels(0);
                  setYtLinkFilter('');
                }}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                title="Clear"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-blue-600 px-5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Search
            </button>
          </div>

          {/* Scope + Engine + Depth Strip */}
          {mode === 'web' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  ['all', `All (${enabledSites.length})`],
                  ['ar', `Arabic (${enabledSites.filter((s) => s.lang === 'ar').length})`],
                  ['en', `English (${enabledSites.filter((s) => s.lang === 'en').length})`],
                  ['custom', `My Sites (${enabledSites.filter((s) => s.custom).length})`],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { setLang(id); setSearchScope('scholars'); setSelectedSites([]); }}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      searchScope === 'scholars' && lang === id
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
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
                      ? 'bg-slate-800 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Broad Web
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={searchEngine}
                  onChange={(e) => setSearchEngine(e.target.value as 'auto' | 'tavily' | 'duckduckgo')}
                  aria-label="Web search engine"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                >
                  <option value="auto">{apis.tavily_api ? 'Auto (Tavily → DDG)' : 'Auto (DuckDuckGo)'}</option>
                  <option value="tavily">Tavily API</option>
                  <option value="duckduckgo">DuckDuckGo</option>
                </select>
                {searchEngine !== 'duckduckgo' && apis.tavily_api && (
                  <>
                    <select
                      value={searchDepth}
                      onChange={(e) => setSearchDepth(e.target.value as 'basic' | 'advanced')}
                      aria-label="Search depth"
                      title="Fast (1 credit) returns clean summaries; Deep (2 credits) returns reranked passages."
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      <option value="basic">Fast (1 cr)</option>
                      <option value="advanced">Deep (2 cr)</option>
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 select-none">
                      <input
                        type="checkbox"
                        checked={wantAnswer}
                        onChange={(e) => setWantAnswer(e.target.checked)}
                        className="h-3 w-3 rounded border-slate-300 text-blue-600"
                      />
                      Summary
                    </label>
                  </>
                )}
              </div>
            </div>
          )}

          {/* YouTube Channel Scope + Sort Strip */}
          {mode === 'youtube' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedChannels([])}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    selectedChannels.length === 0
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  All ({enabledChannels.length})
                </button>
                {selectedChannels.slice(0, 4).map((cid) => {
                  const found = enabledChannels.find((c) => c.id === cid);
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => setSelectedChannels((prev) => prev.filter((x) => x !== cid))}
                      className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
                      title="Remove channel filter"
                    >
                      <span dir="auto" className="max-w-[120px] truncate">{found?.label || cid}</span>
                      <X className="h-3 w-3" />
                    </button>
                  );
                })}
                {selectedChannels.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowChannelPicker(true)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    +{selectedChannels.length - 4} more
                  </button>
                )}
                <span className="text-[10px] text-slate-400">
                  {apis.youtube_api ? 'Queries up to 6 channels in parallel (quota-safe)' : 'Zero-key direct channel links mode'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={ytOrder}
                  onChange={(e) => {
                    const next = e.target.value as 'relevance' | 'date' | 'viewCount';
                    setYtOrder(next);
                    if (hasSearched && apis.youtube_api && query.trim()) {
                      void runYoutubeSearch(next);
                    }
                  }}
                  aria-label="YouTube sort order"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                >
                  <option value="relevance">Sort: Relevance</option>
                  <option value="date">Sort: Newest</option>
                  <option value="viewCount">Sort: Most Viewed</option>
                </select>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Web Search Results Area (Two-Column Desktop Layout) */}
      {mode === 'web' && hasSearched && (
        loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-xs font-medium text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-600" />
            Searching curated scholarly sources...
          </div>
        ) : webItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">No matching articles found on your selected sites.</p>
            <p className="text-xs text-slate-500">
              Try switching to <strong>Arabic</strong>, <strong>Deep (2 cr)</strong>, or <strong>Broad Web</strong>, or check the external links below.
            </p>
            <div className="flex justify-center gap-2 pt-2">
              {googleUrl && (
                <a href={googleUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                  Google <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {ddgUrl && (
                <a href={ddgUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">
                  DuckDuckGo <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
            {/* Left Sticky Facet Sidebar */}
            <aside className="w-full space-y-3 rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-4 lg:w-64 lg:shrink-0">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-blue-600" />
                    Sources ({domainCounts.length})
                  </span>
                  {resultDomainFilter && (
                    <button
                      type="button"
                      onClick={() => setResultDomainFilter('')}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  {totalResults} results · {uniqueSitesCount || domainCounts.length} sites
                </p>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setResultDomainFilter('')}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    !resultDomainFilter ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>All Sources</span>
                  <span className="text-[10px] opacity-80">{webItems.length}</span>
                </button>
                {domainCounts.map((dc) => {
                  const active = resultDomainFilter === dc.domain;
                  return (
                    <button
                      key={dc.domain}
                      type="button"
                      onClick={() => setResultDomainFilter(active ? '' : dc.domain)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition ${
                        active
                          ? 'bg-blue-50 font-bold text-blue-700 ring-1 ring-blue-200'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span dir="auto" className="truncate">{dc.label}</span>
                      <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {dc.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">External Engines</div>
                <div className="flex flex-col gap-1.5">
                  {googleUrl && (
                    <a href={googleUrl} target="_blank" rel="noreferrer" className="inline-flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                      Open in Google <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {ddgUrl && (
                    <a href={ddgUrl} target="_blank" rel="noreferrer" className="inline-flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                      Open in DuckDuckGo <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => copyText(googleUrl || query.trim(), 'Copied search URL!')}
                    className="inline-flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Share Query URL <Share2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </aside>

            {/* Right Main Results Column */}
            <div className="min-w-0 flex-1 space-y-3">
              {/* Summary Status + View/Sort Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                <span className="app-ref-text text-xs font-medium text-slate-600">
                  {engineUsed === 'google_cse'
                    ? `Google CSE · ~${totalResults.toLocaleString()} results (Page ${currentPage})`
                    : note}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'diverse' | 'score' | 'site')}
                    aria-label="Sort results"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    <option value="diverse">Sort: Diverse Sites</option>
                    <option value="score">Sort: Best Match %</option>
                    <option value="site">Sort: Site A–Z</option>
                  </select>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewLayout('list')}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                        viewLayout === 'list' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      <List className="h-3 w-3" /> List
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewLayout('grouped')}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                        viewLayout === 'grouped' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      <Layers className="h-3 w-3" /> By Site
                    </button>
                  </div>
                </div>
              </div>

              {/* Optional Tavily AI Quick Summary Card */}
              {aiAnswer && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                      Quick Synthesis (from curated sources)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(aiAnswer, 'Summary copied!')}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-50"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                  <p
                    dir={isMostlyAr(aiAnswer) ? 'rtl' : 'ltr'}
                    className={
                      isMostlyAr(aiAnswer)
                        ? 'app-arabic-body !text-[0.98rem] !leading-[1.9] text-right text-slate-800'
                        : 'app-body-text text-[13px] leading-relaxed text-slate-800'
                    }
                  >
                    {aiAnswer}
                  </p>
                  <p className="app-ref-text text-[10px] text-emerald-800/80">
                    Always verify Islamic rulings directly in the linked scholarly articles below.
                  </p>
                </div>
              )}

              {/* Results: List View vs Grouped by Site */}
              {viewLayout === 'list' ? (
                <div className="space-y-2.5">
                  {sortedWebItems.map((it) => renderResultCard(it, false))}
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedBySite.map((grp) => (
                    <section key={grp.domain} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white border border-slate-200 text-[10px] font-bold uppercase text-blue-700">
                            {grp.domain.charAt(0)}
                          </span>
                          <div>
                            <h3 dir={isMostlyAr(grp.label) ? 'rtl' : 'ltr'} className="text-xs font-bold text-slate-900">
                              {grp.label}
                            </h3>
                            <p className="text-[10px] text-slate-400">{grp.domain}</p>
                          </div>
                        </div>
                        <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {grp.items.length} result{grp.items.length > 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        {grp.items.map((it) => renderResultCard(it, true))}
                      </div>
                    </section>
                  ))}
                </div>
              )}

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
          </div>
        )
      )}

      {/* YouTube Results Area (Two-Column Desktop Layout) */}
      {mode === 'youtube' && hasSearched && (
        loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-xs font-medium text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-600" />
            Searching scholar YouTube channels...
          </div>
        ) : videos.length > 0 ? (
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
            {/* Left Sticky Channel Facet Sidebar */}
            <aside className="w-full space-y-3 rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-4 lg:w-64 lg:shrink-0">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-blue-600" />
                    Channels ({ytChannelCounts.length})
                  </span>
                  {resultChannelFilter && (
                    <button
                      type="button"
                      onClick={() => setResultChannelFilter('')}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  {videos.length} videos · {ytUniqueChannels || ytChannelCounts.length} channels
                </p>
              </div>

              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setResultChannelFilter('')}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    !resultChannelFilter ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>All Channels</span>
                  <span className="text-[10px] opacity-80">{videos.length}</span>
                </button>
                {ytChannelCounts.map((cc) => {
                  const active = resultChannelFilter === cc.id;
                  return (
                    <button
                      key={cc.id}
                      type="button"
                      onClick={() => setResultChannelFilter(active ? '' : cc.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition ${
                        active
                          ? 'bg-blue-50 font-bold text-blue-700 ring-1 ring-blue-200'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span dir="auto" className="truncate">{cc.label}</span>
                      <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {cc.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Direct Links ({channelLinks.length})
                </div>
                {ytSearchUrl && (
                  <a
                    href={ytSearchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Open YouTube Search <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <div className="max-h-48 space-y-1 overflow-y-auto pr-0.5">
                  {channelLinks.map((cl) => (
                    <a
                      key={cl.id}
                      href={cl.search_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-blue-700"
                    >
                      <span dir="auto" className="truncate">{cl.label}</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" />
                    </a>
                  ))}
                </div>
              </div>
            </aside>

            {/* Right Main Video Results Column */}
            <div className="min-w-0 flex-1 space-y-3">
              {/* Summary Status + View/Sort Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                <span className="app-ref-text text-xs font-medium text-slate-600">
                  {note || `Showing ${filteredVideos.length} videos`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={ytOrder}
                    onChange={(e) => {
                      const next = e.target.value as 'relevance' | 'date' | 'viewCount';
                      setYtOrder(next);
                      if (apis.youtube_api && query.trim()) {
                        void runYoutubeSearch(next);
                      }
                    }}
                    aria-label="Sort videos"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    <option value="relevance">Sort: Diverse / Relevant</option>
                    <option value="date">Sort: Newest First</option>
                    <option value="viewCount">Sort: Most Viewed</option>
                  </select>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setYtViewLayout('grid')}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                        ytViewLayout === 'grid' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      <LayoutGrid className="h-3 w-3" /> Grid
                    </button>
                    <button
                      type="button"
                      onClick={() => setYtViewLayout('grouped')}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                        ytViewLayout === 'grouped' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      <Layers className="h-3 w-3" /> By Channel
                    </button>
                  </div>
                </div>
              </div>

              {ytViewLayout === 'grid' ? (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredVideos.map((v) => renderVideoCard(v, false))}
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedVideosByChannel.map((grp) => (
                    <section key={grp.id} className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-[11px] font-bold uppercase text-blue-700">
                            {grp.label.charAt(0)}
                          </span>
                          <div className="min-w-0">
                            <h3 dir={isMostlyAr(grp.label) ? 'rtl' : 'ltr'} className="truncate text-xs font-bold text-slate-900">
                              {grp.label}
                            </h3>
                            <p className="truncate text-[10px] text-slate-400">{grp.subtitle}</p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {grp.items.length} video{grp.items.length > 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        {grp.items.map((v) => renderVideoCard(v, true))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : channelLinks.length > 0 ? (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900">Direct Scholar Channel Search ({channelLinks.length})</h3>
                {note && <p className="text-xs text-slate-500">{note}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={ytLinkFilter}
                  onChange={(e) => setYtLinkFilter(e.target.value)}
                  placeholder="Filter channels..."
                  className="w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-blue-500 focus:bg-white"
                />
                {ytSearchUrl && (
                  <a
                    href={ytSearchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    YouTube Search <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            {filteredChannelLinks.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No scholar channels match "{ytLinkFilter}".</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredChannelLinks.map((cl) => {
                  const clAr = isMostlyAr(cl.label);
                  return (
                    <a
                      key={cl.id}
                      href={cl.search_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 transition hover:border-blue-300 hover:bg-blue-50/50"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-bold uppercase text-blue-700">
                          {cl.label.charAt(0)}
                        </span>
                        <div className="min-w-0">
                          <div
                            dir={clAr ? 'rtl' : 'ltr'}
                            className={`truncate font-semibold text-slate-900 ${
                              clAr ? 'app-arabic-body !text-[0.88rem] !leading-normal' : 'text-xs'
                            }`}
                          >
                            {cl.label}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">{cl.id}</div>
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-blue-700">
                        Search <ExternalLink className="h-2.5 w-2.5" />
                      </span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">No YouTube results or channels available.</p>
            <p className="text-xs text-slate-500">
              {note || 'Check your selected channels or open YouTube directly below.'}
            </p>
            {ytSearchUrl && (
              <div className="pt-2">
                <a
                  href={ytSearchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Open on YouTube <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>
        )
      )}

      {/* ---------------- MODAL 1: Site Picker ---------------- */}
      {showPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowPicker(false)}>
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="border-b border-slate-100 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Select Sites ({selectedSites.length} of {enabledSites.length})</h3>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setSelectedSites(pickerSites.map((s) => s.domain))} className="text-xs font-semibold text-blue-600">All</button>
                  <button type="button" onClick={() => setSelectedSites([])} className="text-xs font-semibold text-slate-500">None</button>
                  <button type="button" onClick={() => setShowPicker(false)}><X className="h-4 w-4 text-slate-400" /></button>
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
                Edit / Delete database sites →
              </button>
              <button type="button" onClick={() => setShowPicker(false)} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white">Done</button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODAL 1B: YouTube Channel Picker (Multi-Select) ---------------- */}
      {showChannelPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowChannelPicker(false)}>
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-2 border-b border-slate-100 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Select Channels ({selectedChannels.length} of {enabledChannels.length})</h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedChannels(pickerChannels.slice(0, 6).map((c) => c.id))}
                    className="text-xs font-semibold text-blue-600"
                    title="Select up to 6 channels for parallel YouTube API search"
                  >
                    Top 6
                  </button>
                  <button type="button" onClick={() => setSelectedChannels(pickerChannels.map((c) => c.id))} className="text-xs font-semibold text-slate-600">All</button>
                  <button type="button" onClick={() => setSelectedChannels([])} className="text-xs font-semibold text-slate-500">None</button>
                  <button type="button" onClick={() => setShowChannelPicker(false)}><X className="h-4 w-4 text-slate-400" /></button>
                </div>
              </div>
              <input
                value={channelPickerSearch}
                onChange={(e) => setChannelPickerSearch(e.target.value)}
                placeholder="Filter scholar channels..."
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
              <p className="text-[10px] text-slate-400">
                YouTube API searches up to 6 selected channels in parallel per query to protect daily quota. Direct links include all selected channels.
              </p>
            </div>
            <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
              {pickerChannels.map((c) => {
                const checked = selectedChannels.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setSelectedChannels((prev) =>
                        prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                      )
                    }
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <div className="min-w-0 pr-2">
                      <div dir="auto" className="truncate text-xs font-semibold text-slate-900">{c.label}</div>
                      <div className="truncate text-[10px] text-slate-400">{c.id}</div>
                    </div>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'}`}>
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 p-3">
              <button
                type="button"
                onClick={() => { setShowChannelPicker(false); setDbTab('channels'); setShowDbManager(true); }}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Edit / Delete channels →
              </button>
              <button type="button" onClick={() => setShowChannelPicker(false)} className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white">Done</button>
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
                <h3 className="text-sm font-bold text-slate-900">Manage Search Engine Database</h3>
                <p className="text-[11px] text-slate-500">Add, edit, disable, or permanently delete ANY website or YouTube channel (including defaults).</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => void handleResetDefaults()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
                  <RotateCcw className="h-3 w-3" /> Restore Defaults
                </button>
                <button type="button" onClick={() => setShowDbManager(false)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setDbTab('sites')} className={`rounded-lg px-3 py-1 text-xs font-semibold ${dbTab === 'sites' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  Websites ({sites.length})
                </button>
                <button type="button" onClick={() => setDbTab('channels')} className={`rounded-lg px-3 py-1 text-xs font-semibold ${dbTab === 'channels' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  YouTube Channels ({channels.length})
                </button>
              </div>
              <input value={dbFilter} onChange={(e) => setDbFilter(e.target.value)} placeholder="Search database..." className="w-48 rounded-lg border border-slate-200 px-2.5 py-1 text-xs" />
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {dbTab === 'sites' ? (
                <>
                  <form onSubmit={handleAddSite} className="grid gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 sm:grid-cols-12">
                    <input value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="domain.com" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5" />
                    <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Label (optional)" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3" />
                    <select value={newLang} onChange={(e) => setNewLang(e.target.value as 'custom' | 'ar' | 'en')} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2">
                      <option value="custom">My Site</option>
                      <option value="ar">Arabic</option>
                      <option value="en">English</option>
                    </select>
                    <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white sm:col-span-2">
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </form>

                  <div className="space-y-1.5">
                    {managedSites.map((s) => (
                      <div key={s.domain} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${s.enabled ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-60'}`}>
                        {editingSite === s.domain ? (
                          <div className="flex flex-1 flex-wrap items-center gap-2">
                            <input value={editSiteDomain} onChange={(e) => setEditSiteDomain(e.target.value)} className="w-40 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <input value={editSiteLabel} onChange={(e) => setEditSiteLabel(e.target.value)} className="w-36 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <select value={editSiteLang} onChange={(e) => setEditSiteLang(e.target.value as 'custom' | 'ar' | 'en')} className="rounded border border-slate-300 px-2 py-1 text-xs">
                              <option value="ar">Arabic</option>
                              <option value="en">English</option>
                              <option value="custom">My Site</option>
                            </select>
                            <button type="button" onClick={() => void handleSaveSiteEdit(s.domain)} className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white">Save</button>
                            <button type="button" onClick={() => setEditingSite(null)} className="rounded border px-2 py-1 text-slate-600">Cancel</button>
                          </div>
                        ) : (
                          <>
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <input type="checkbox" checked={s.enabled} onChange={() => void handleToggleSiteEnabled(s)} title="Include in search" />
                              <span dir="auto" className="truncate font-semibold text-slate-900">{s.label}</span>
                              {s.label !== s.domain && <span className="truncate text-slate-400">({s.domain})</span>}
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">{s.lang}</span>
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
                  <form onSubmit={handleAddChannel} className="grid gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 sm:grid-cols-12">
                    <input value={newChanInput} onChange={(e) => setNewChanInput(e.target.value)} placeholder="Channel ID (UC...) or @handle URL" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5" />
                    <input value={newChanLabel} onChange={(e) => setNewChanLabel(e.target.value)} placeholder="Scholar / channel name" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5" />
                    <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white sm:col-span-2">
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </form>

                  <div className="space-y-1.5">
                    {managedChannels.map((c) => (
                      <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${c.enabled ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-60'}`}>
                        {editingChan === c.id ? (
                          <div className="flex flex-1 flex-wrap items-center gap-2">
                            <input value={editChanLabel} onChange={(e) => setEditChanLabel(e.target.value)} className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <input value={editChanId} onChange={(e) => setEditChanId(e.target.value)} className="w-48 rounded border border-slate-300 px-2 py-1 text-xs" />
                            <button type="button" onClick={() => void handleSaveChanEdit(c.id)} className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white">Save</button>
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
              <h3 className="text-sm font-bold text-slate-900">Fatwa Search API Keys</h3>
              <button type="button" onClick={() => setShowApiModal(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <p className="text-[11px] text-slate-500">
              Stored privately in your local SQLite database (never exposed back to the browser). Leave blank to keep existing saved keys. Zero-key <strong>DuckDuckGo</strong> always works as fallback.
            </p>
            {[
              {
                field: 'tavily_api_key',
                label: 'Tavily API Key (Recommended — Free 1,000/mo)',
                hint: 'No credit card required. Get a free key at app.tavily.com.',
                link: 'https://app.tavily.com',
                set: apis.tavily_api_key_set,
                val: kTavily,
                setter: setKTavily,
              },
              {
                field: 'youtube_api_key',
                label: 'YouTube Data API v3 Key',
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

            <details className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <summary className="cursor-pointer text-[11px] font-semibold text-slate-600">
                Legacy: Google Custom Search (shutting down Jan 1, 2027)
              </summary>
              <div className="mt-2.5 space-y-2.5">
                {[
                  { field: 'google_cse_api_key', label: 'Google Custom Search API Key', set: apis.google_cse_api_key_set, val: kGoogle, setter: setKGoogle },
                  { field: 'search_engine_id_ar', label: 'Search Engine ID (Arabic / Default CX)', set: apis.search_engine_id_ar_set, val: kCxAr, setter: setKCxAr },
                  { field: 'search_engine_id_en', label: 'Search Engine ID (English CX)', set: apis.search_engine_id_en_set, val: kCxEn, setter: setKCxEn },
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
                {savingKeys ? 'Saving...' : 'Save Keys'}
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
              <button type="button" onClick={() => setActiveVideo(null)}><X className="h-4 w-4 text-slate-400" /></button>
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
            <div className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                {activeVideo.duration && (
                  <span className="inline-flex items-center gap-1 tabular-nums font-semibold text-slate-700">
                    {activeVideo.duration}
                  </span>
                )}
                {activeVideo.views_label && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Eye className="h-3.5 w-3.5 text-slate-400" /> {activeVideo.views_label} views
                  </span>
                )}
                {activeVideo.published_at && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" /> {activeVideo.published_at}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(activeVideo.url, 'Video link copied!')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Link
                </button>
                <a href={activeVideo.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  disabled={importingVideoId === activeVideo.video_id}
                  onClick={() => void handleImportVideo(activeVideo)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {importingVideoId === activeVideo.video_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Import into Lecture Studio
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
