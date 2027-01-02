import { Fragment, type ReactNode, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2, Pencil, PlayCircle, Trash2, X } from 'lucide-react';
import { Dialog } from '../../ui/Dialog';
import { Choices, Field, SecretInput, Switch } from '../../ui/fields';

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
      <mark key={idx} className="rounded bg-warn-soft px-0.5 text-ink">
        {part}
      </mark>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    )
  );
}

type SiteLang = SiteItem['lang'];

const SCOPES: { value: 'all' | SiteLang | 'broad'; label: string }[] = [
  { value: 'all', label: 'All sites' },
  { value: 'ar', label: 'Arabic' },
  { value: 'en', label: 'English' },
  { value: 'custom', label: 'My sites' },
  { value: 'broad', label: 'Whole web' },
];

function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">
      <bdi>{children}</bdi>
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
    </a>
  );
}

interface FacetListProps {
  title: string;
  all: string;
  total: number;
  items: { id: string; label: string; count: number }[];
  value: string;
  onChange: (id: string) => void;
}

/** Narrows the results already on the page to one site or channel. */
function FacetList({ title, all, total, items, value, onChange }: FacetListProps) {
  return (
    <div role="group" aria-label={title} className="max-h-60 overflow-y-auto [scrollbar-width:thin] lg:max-h-none">
      {[{ id: '', label: all, count: total }, ...items].map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={`flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-start text-sm ${
            value === item.id ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-subtle'
          }`}
        >
          <bdi className="truncate">{item.label}</bdi>
          <span className="tabular-nums">{item.count}</span>
        </button>
      ))}
    </div>
  );
}

interface SortSelectProps<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

function SortSelect<T extends string>({ value, options, onChange }: SortSelectProps<T>) {
  return (
    <label className="flex items-center gap-2 text-sm">
      Sort by
      <select className="field w-auto" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

interface ResultBarProps {
  note: string;
  sort?: ReactNode;
  groupLabel: string;
  grouped: boolean;
  onGrouped: (grouped: boolean) => void;
}

function ResultBar({ note, sort, groupLabel, grouped, onGrouped }: ResultBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
      <p className="text-ink-2" role="status">{note}</p>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={grouped} onChange={(e) => onGrouped(e.target.checked)} />
          {groupLabel}
        </label>
        {sort}
      </div>
    </div>
  );
}

function VideoFacts({ video, showChannel }: { video: VideoResult; showChannel: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-3 text-xs text-ink-2">
      {showChannel && <bdi>{video.channel_label || video.channel_title}</bdi>}
      {video.views_label && <span className="tabular-nums">{video.views_label} views</span>}
      {video.published_at && <span className="tabular-nums">{video.published_at}</span>}
    </div>
  );
}

interface PickerDialogProps {
  title: string;
  filterLabel: string;
  hint?: string;
  items: { id: string; label: string }[];
  chosen: string[];
  onChange: (ids: string[]) => void;
  onEdit: () => void;
  onClose: () => void;
}

function PickerDialog({ title, filterLabel, hint, items, chosen, onChange, onEdit, onClose }: PickerDialogProps) {
  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase();
  const shown = q ? items.filter((i) => i.label.toLowerCase().includes(q) || i.id.toLowerCase().includes(q)) : items;
  return (
    <Dialog title={title} className="dialog-md" onClose={onClose}>
      <div className="space-y-3">
        {hint && <p className="hint">{hint}</p>}
        <input type="search" className="field" aria-label={filterLabel} placeholder={filterLabel} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <div className="flex gap-4 text-sm">
          <button type="button" className="link" onClick={() => onChange([...new Set([...chosen, ...shown.map((i) => i.id)])])}>
            Choose all
          </button>
          <button type="button" className="link" onClick={() => onChange([])}>
            Clear
          </button>
        </div>
        <ul className="max-h-[45vh] overflow-y-auto [scrollbar-width:thin]">
          {shown.map((i) => (
            <li key={i.id}>
              <label className="flex items-center gap-3 rounded-sm px-2 py-2 text-sm hover:bg-subtle" title={i.id}>
                <input
                  type="checkbox"
                  checked={chosen.includes(i.id)}
                  onChange={() => onChange(chosen.includes(i.id) ? chosen.filter((id) => id !== i.id) : [...chosen, i.id])}
                />
                <bdi className="truncate">{i.label}</bdi>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3">
          <button type="button" className="link text-sm" onClick={onEdit}>
            Edit this list
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function LangSelect({ value, onChange }: { value: SiteLang; onChange: (lang: SiteLang) => void }) {
  return (
    <select className="field w-auto" aria-label="Group" value={value} onChange={(e) => onChange(e.target.value as SiteLang)}>
      <option value="custom">My sites</option>
      <option value="ar">Arabic</option>
      <option value="en">English</option>
    </select>
  );
}

function RowActions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex shrink-0">
      <button type="button" className="btn btn-quiet btn-icon" title="Edit" aria-label={`Edit ${name}`} onClick={onEdit}>
        <Pencil className="h-4 w-4" />
      </button>
      <button type="button" className="btn btn-quiet btn-icon" title="Delete" aria-label={`Delete ${name}`} onClick={onDelete}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

interface KeyFieldProps {
  label: string;
  hint: ReactNode;
  saved: boolean;
  value: string;
  onChange: (value: string) => void;
  onRemove: () => void;
}

function KeyField({ label, hint, saved, value, onChange, onRemove }: KeyFieldProps) {
  return (
    <div className="space-y-1.5">
      <Field label={label} hint={hint}>
        {(ids) => (
          <SecretInput {...ids} value={value} onChange={(e) => onChange(e.target.value)} placeholder={saved ? 'A key is saved. Paste a new one to replace it' : 'Paste the key'} />
        )}
      </Field>
      {saved && (
        <button type="button" className="link text-sm" onClick={onRemove}>
          Remove the saved key
        </button>
      )}
    </div>
  );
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
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [aiAnswer, setAiAnswer] = useState('');
  const [note, setNote] = useState('');
  const [webItems, setWebItems] = useState<WebResult[]>([]);
  const [googleUrl, setGoogleUrl] = useState('');
  const [ddgUrl, setDdgUrl] = useState('');
  const [videos, setVideos] = useState<VideoResult[]>([]);
  const [ytSearchUrl, setYtSearchUrl] = useState('');
  const [channelLinks, setChannelLinks] = useState<ChannelLink[]>([]);
  const [activeVideo, setActiveVideo] = useState<VideoResult | null>(null);
  const [importingVideoId, setImportingVideoId] = useState<string | null>(null);

  // Modals
  const [showPicker, setShowPicker] = useState(false);
  const [showChannelPicker, setShowChannelPicker] = useState(false);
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
      notify('Could not load the list of sites and channels.');
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const enabledSites = useMemo(() => sites.filter((s) => s.enabled !== false), [sites]);
  const hasOwnSites = enabledSites.some((s) => s.custom);
  // "My sites" is not offered once the last one is deleted or turned off.
  const scope = lang === 'custom' && !hasOwnSites ? 'all' : lang;
  const chosenSites = useMemo(
    () => selectedSites.filter((domain) => enabledSites.some((s) => s.domain === domain)),
    [selectedSites, enabledSites]
  );
  const enabledChannels = useMemo(() => channels.filter((c) => c.enabled !== false), [channels]);

  const pickerSites = useMemo(
    () =>
      enabledSites
        .filter((s) => scope === 'all' || (scope === 'custom' ? s.custom : s.lang === scope))
        .map((s) => ({ id: s.domain, label: s.label })),
    [enabledSites, scope]
  );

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
    const map = new Map<string, { domain: string; label: string; count: number }>();
    for (const it of webItems) {
      const prev = map.get(it.displayLink);
      if (prev) prev.count += 1;
      else
        map.set(it.displayLink, {
          domain: it.displayLink,
          label: it.source_label || it.displayLink,
          count: 1,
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
    const map = new Map<string, { domain: string; label: string; items: WebResult[] }>();
    for (const it of sortedWebItems) {
      const prev = map.get(it.displayLink);
      if (prev) prev.items.push(it);
      else
        map.set(it.displayLink, {
          domain: it.displayLink,
          label: it.source_label || it.displayLink,
          items: [it],
        });
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length || a.domain.localeCompare(b.domain));
  }, [sortedWebItems]);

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
    const map = new Map<string, { id: string; label: string; items: VideoResult[] }>();
    for (const v of filteredVideos) {
      const id = v.channel_id || v.channel_title;
      const label = v.channel_label || v.channel_title || id;
      const prev = map.get(id);
      if (prev) prev.items.push(v);
      else map.set(id, { id, label, items: [v] });
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label));
  }, [filteredVideos]);

  const filteredChannelLinks = useMemo(() => {
    const q = ytLinkFilter.trim().toLowerCase();
    if (!q) return channelLinks;
    return channelLinks.filter((cl) => cl.label.toLowerCase().includes(q) || cl.id.toLowerCase().includes(q));
  }, [channelLinks, ytLinkFilter]);

  const runWebSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setHasSearched(true);
    setLastQuery(q);
    setResultDomainFilter('');
    setExpandedLinks({});
    setAiAnswer('');
    setNote('');
    try {
      const sp = new URLSearchParams({
        q,
        lang: scope,
        mode: searchScope,
        // The choice is hidden without a Tavily key, so it must not be sent either.
        engine: apis.tavily_api ? searchEngine : 'auto',
        depth: searchDepth,
        answer: wantAnswer ? '1' : '0',
      });
      if (searchScope === 'scholars' && chosenSites.length > 0) {
        sp.set('sites', chosenSites.join(','));
      }
      const r = await fetch(`/api/sources/fatwa/search?${sp.toString()}`);
      const d = await r.json();
      if (d.google_url) setGoogleUrl(d.google_url);
      if (d.ddg_url) setDdgUrl(d.ddg_url);
      if (!r.ok) throw new Error(d.error || 'Search failed.');
      setWebItems(Array.isArray(d.items) ? d.items : []);
      setAiAnswer(d.answer || '');
      setNote(d.note || '');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const runYoutubeSearch = async (overrideOrder?: 'relevance' | 'date' | 'viewCount') => {
    const q = query.trim();
    if (!q) return;
    const orderToUse = overrideOrder ?? ytOrder;
    setLoading(true);
    setHasSearched(true);
    setLastQuery(q);
    setResultChannelFilter('');
    setYtLinkFilter('');
    setNote('');
    try {
      const sp = new URLSearchParams({ q, maxResults: '18', order: orderToUse });
      if (selectedChannels.length === 1) sp.set('channel_id', selectedChannels[0]);
      else if (selectedChannels.length > 1) sp.set('channel_ids', selectedChannels.join(','));
      const r = await fetch(`/api/sources/fatwa/youtube?${sp.toString()}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'YouTube search failed.');
      setVideos(Array.isArray(d.videos) ? d.videos : []);
      setChannelLinks(Array.isArray(d.channel_links) ? d.channel_links : []);
      setYtSearchUrl(d.youtube_search_url || '');
      setNote(d.note || '');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'web') void runWebSearch();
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
      notify(`Imported "${video.title}".`);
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
      notify(`Deleted ${domain}.`);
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
      notify('Channel deleted.');
    }
  };

  const handleResetDefaults = async () => {
    if (!window.confirm('Restore the original sites and channels? The ones you added are kept.')) return;
    const r = await fetch('/api/sources/fatwa/reset-defaults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keep_custom: true }),
    });
    const d = await r.json();
    if (r.ok) {
      setSites(d.sites || []);
      setChannels(d.channels || []);
      notify('Original sites and channels restored.');
    }
  };

  const handleSaveApiKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKeys(true);
    try {
      const payload: Record<string, string> = {};
      if (kTavily.trim()) payload.tavily_api_key = kTavily.trim();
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
      setKYt('');
      setShowApiModal(false);
      notify('Keys saved.');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setSavingKeys(false);
    }
  };

  const clearApiKeys = async (fields: string[]) => {
    const r = await fetch('/api/sources/fatwa/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(fields.map((field) => [field, '__CLEAR__']))),
    });
    const d = await r.json();
    if (r.ok) {
      setApis(d.apis);
      notify('Key removed.');
    }
  };

  const openManager = (tab: 'sites' | 'channels') => {
    setDbTab(tab);
    setDbFilter('');
    setShowDbManager(true);
  };

  const clearResults = () => {
    setHasSearched(false);
    setWebItems([]);
    setAiAnswer('');
    setVideos([]);
    setChannelLinks([]);
    setYtSearchUrl('');
    setYtLinkFilter('');
  };

  const exploreLinks = (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm lg:flex-col lg:items-start">
      {googleUrl && <OutLink href={googleUrl}>Search Google</OutLink>}
      {ddgUrl && <OutLink href={ddgUrl}>Search DuckDuckGo</OutLink>}
      {googleUrl && (
        <button type="button" className="link" onClick={() => copyText(googleUrl, 'Search link copied.')}>
          Copy the Google search link
        </button>
      )}
    </div>
  );

  const renderResult = (it: WebResult, showSource = true) => {
    const expanded = Boolean(expandedLinks[it.link]);
    const hasMoreText = Boolean(it.snippet && it.excerpt && it.snippet.length > it.excerpt.length + 12);
    const titleAr = isMostlyAr(it.title);
    const bodyAr = isMostlyAr(it.snippet || it.excerpt);
    const body = expanded ? it.snippet : it.excerpt || it.snippet;
    return (
      <article key={it.link} className="space-y-1.5 py-4">
        {showSource && (
          <div className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
            {it.favicon && !brokenFavicons[it.displayLink] && (
              <img
                src={it.favicon}
                alt=""
                onError={() => setBrokenFavicons((prev) => ({ ...prev, [it.displayLink]: true }))}
                className="h-4 w-4 shrink-0 object-contain"
              />
            )}
            <bdi className="truncate">{it.source_label || it.displayLink}</bdi>
          </div>
        )}
        <a
          href={it.link}
          target="_blank"
          rel="noreferrer"
          dir={titleAr ? 'rtl' : 'ltr'}
          lang={titleAr ? 'ar' : undefined}
          className={`block font-semibold text-accent-ink hover:underline ${titleAr ? 'app-arabic-body !text-lg !leading-relaxed' : 'text-base leading-snug'}`}
        >
          {it.title}
        </a>
        {body && (
          <p
            dir={bodyAr ? 'rtl' : 'ltr'}
            lang={bodyAr ? 'ar' : undefined}
            className={`text-ink-2 ${bodyAr ? 'app-arabic-body !text-base !leading-[1.9]' : 'text-sm leading-relaxed'}`}
          >
            {renderHighlighted(body, lastQuery || query)}
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {hasMoreText && (
            <button
              type="button"
              className="link"
              aria-expanded={expanded}
              onClick={() => setExpandedLinks((prev) => ({ ...prev, [it.link]: !prev[it.link] }))}
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          )}
          <button type="button" className="link" onClick={() => copyText(it.link, 'Link copied.')}>
            Copy link
          </button>
          <button
            type="button"
            className="link"
            title="Title, link and site, in Markdown"
            onClick={() => copyText(`[${it.title}](${it.link}) — ${it.displayLink}`, 'Citation copied.')}
          >
            Copy citation
          </button>
        </div>
      </article>
    );
  };

  const renderVideo = (v: VideoResult, showChannel = true) => {
    const titleAr = isMostlyAr(v.title);
    return (
      <article key={v.video_id} className="flex min-w-0 flex-col gap-2">
        <button
          type="button"
          onClick={() => setActiveVideo(v)}
          className="relative aspect-video w-full overflow-hidden rounded-md bg-subtle"
          aria-label={`Play ${v.title}`}
        >
          {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />}
          <span className="absolute bottom-1.5 left-1.5 rounded bg-black/80 p-1 text-white">
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
          </span>
          {v.duration && (
            <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-2xs tabular-nums text-white">{v.duration}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveVideo(v)}
          dir={titleAr ? 'rtl' : 'ltr'}
          lang={titleAr ? 'ar' : undefined}
          className={`line-clamp-2 text-start font-semibold text-ink hover:text-accent-ink ${titleAr ? 'app-arabic-body !text-base !leading-relaxed' : 'text-sm leading-snug'}`}
        >
          {renderHighlighted(v.title, lastQuery || query)}
        </button>
        <VideoFacts video={v} showChannel={showChannel} />
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <button type="button" className="link" disabled={importingVideoId === v.video_id} onClick={() => void handleImportVideo(v)}>
            {importingVideoId === v.video_id ? 'Importing' : 'Import as a lecture'}
          </button>
          <button type="button" className="link" onClick={() => copyText(v.url, 'Link copied.')}>
            Copy link
          </button>
          <OutLink href={v.url}>YouTube</OutLink>
        </div>
      </article>
    );
  };

  const busy = (text: string) => (
    <p className="flex items-center gap-2 py-10 text-sm text-ink-2" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      {text}
    </p>
  );

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Choices
            label="Where to search"
            hideLabel
            value={mode}
            options={[
              { value: 'web', label: 'Websites' },
              { value: 'youtube', label: 'YouTube' },
            ]}
            onChange={(next) => {
              setMode(next);
              setHasSearched(false);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => openManager(mode === 'youtube' ? 'channels' : 'sites')}>
              {mode === 'youtube' ? 'Edit channels' : 'Edit sites'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setShowApiModal(true)}>
              API keys
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="search"
            dir="auto"
            className="field min-w-0 flex-1"
            aria-label={mode === 'web' ? 'Search scholars’ websites' : 'Search scholars’ YouTube channels'}
            placeholder={mode === 'web' ? 'For example: combining prayers, or حكم صلاة الوتر' : 'For example: tawheed, or الطلاق'}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value) clearResults();
            }}
          />
          <button type="submit" className="btn btn-primary" disabled={loading || !query.trim()}>
            Search
          </button>
        </div>

        {mode === 'web' ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Choices
              label="Sites to search"
              hideLabel
              value={searchScope === 'broad' ? 'broad' : scope}
              options={SCOPES.filter((s) => s.value !== 'custom' || hasOwnSites)}
              onChange={(next) => {
                setSearchScope(next === 'broad' ? 'broad' : 'scholars');
                if (next !== 'broad') setLang(next);
                setSelectedSites([]);
              }}
            />
            {searchScope === 'scholars' && (
              <button type="button" className="link text-sm" onClick={() => setShowPicker(true)}>
                {chosenSites.length > 0 ? `${chosenSites.length} ${chosenSites.length === 1 ? 'site' : 'sites'} chosen` : 'Choose sites'}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {selectedChannels.slice(0, 4).map((id) => {
              const name = enabledChannels.find((c) => c.id === id)?.label || id;
              return (
                <button
                  key={id}
                  type="button"
                  className="btn"
                  aria-label={`Stop searching only ${name}`}
                  onClick={() => setSelectedChannels((prev) => prev.filter((x) => x !== id))}
                >
                  <bdi className="max-w-40 truncate">{name}</bdi>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              );
            })}
            <button type="button" className="link text-sm" onClick={() => setShowChannelPicker(true)}>
              {selectedChannels.length > 4 ? `and ${selectedChannels.length - 4} more` : selectedChannels.length > 0 ? 'Change channels' : 'Choose channels'}
            </button>
            {apis.youtube_api && (
              <div className="ms-auto">
                <SortSelect
                  value={ytOrder}
                  options={[
                    { value: 'relevance', label: 'Best match' },
                    { value: 'date', label: 'Newest' },
                    { value: 'viewCount', label: 'Most viewed' },
                  ]}
                  onChange={(next) => {
                    setYtOrder(next);
                    if (hasSearched && query.trim()) void runYoutubeSearch(next);
                  }}
                />
              </div>
            )}
          </div>
        )}

        {mode === 'web' && apis.tavily_api && (
          <details>
            <summary className="w-fit text-sm underline decoration-line-strong underline-offset-4">Search options</summary>
            <div className="mt-3 max-w-md space-y-4">
              <Choices
                label="Search engine"
                value={searchEngine}
                options={[
                  { value: 'auto', label: 'Automatic' },
                  { value: 'tavily', label: 'Tavily' },
                  { value: 'duckduckgo', label: 'DuckDuckGo' },
                ]}
                onChange={setSearchEngine}
              />
              {searchEngine !== 'duckduckgo' && (
                <>
                  <Choices
                    label="Tavily search"
                    value={searchDepth}
                    options={[
                      { value: 'basic', label: 'Fast, 1 credit' },
                      { value: 'advanced', label: 'Deep, 2 credits' },
                    ]}
                    onChange={setSearchDepth}
                  />
                  <Switch label="Summarise the results" checked={wantAnswer} onChange={setWantAnswer} />
                </>
              )}
            </div>
          </details>
        )}
      </form>

      {mode === 'web' &&
        hasSearched &&
        (loading ? (
          busy('Searching')
        ) : webItems.length === 0 ? (
          <div className="space-y-3 py-6">
            <h2 className="text-base font-semibold">Nothing found</h2>
            <p className="text-sm text-ink-2">
              {searchScope === 'broad' ? 'Try other words.' : 'Try other words, or choose Whole web.'}
            </p>
            {exploreLinks}
          </div>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <aside className="space-y-5 lg:sticky lg:top-4 lg:w-56 lg:shrink-0">
              {domainCounts.length > 1 && (
                <FacetList
                  title="Site"
                  all="All sites"
                  total={webItems.length}
                  items={domainCounts.map((d) => ({ id: d.domain, label: d.label, count: d.count }))}
                  value={resultDomainFilter}
                  onChange={setResultDomainFilter}
                />
              )}
              {exploreLinks}
            </aside>
            <div className="min-w-0 flex-1 space-y-4">
              <ResultBar
                note={note}
                sort={
                  <SortSelect
                    value={sortBy}
                    options={[
                      { value: 'diverse', label: 'Mixed sites' },
                      { value: 'score', label: 'Best match' },
                      { value: 'site', label: 'Site name' },
                    ]}
                    onChange={setSortBy}
                  />
                }
                groupLabel="Group by site"
                grouped={viewLayout === 'grouped'}
                onGrouped={(on) => setViewLayout(on ? 'grouped' : 'list')}
              />
              {aiAnswer && (
                <section className="space-y-2 rounded-md bg-sunken p-4">
                  <h2 className="text-sm font-semibold">Summary</h2>
                  <p
                    dir={isMostlyAr(aiAnswer) ? 'rtl' : 'ltr'}
                    className={isMostlyAr(aiAnswer) ? 'app-arabic-body !text-base !leading-[1.9]' : 'text-sm leading-relaxed'}
                  >
                    {aiAnswer}
                  </p>
                  <p className="hint">Written by AI. Check every ruling in the articles below.</p>
                  <button type="button" className="link text-xs" onClick={() => copyText(aiAnswer, 'Summary copied.')}>
                    Copy summary
                  </button>
                </section>
              )}
              {viewLayout === 'list' ? (
                <div className="divide-y divide-line">{sortedWebItems.map((it) => renderResult(it))}</div>
              ) : (
                groupedBySite.map((group) => (
                  <section key={group.domain}>
                    <h2 className="text-base font-semibold">
                      <bdi>{group.label}</bdi>
                    </h2>
                    <div className="divide-y divide-line">{group.items.map((it) => renderResult(it, false))}</div>
                  </section>
                ))
              )}
            </div>
          </div>
        ))}

      {mode === 'youtube' &&
        hasSearched &&
        (loading ? (
          busy('Searching YouTube')
        ) : videos.length > 0 ? (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <aside className="space-y-5 lg:sticky lg:top-4 lg:w-56 lg:shrink-0">
              {ytChannelCounts.length > 1 && (
                <FacetList
                  title="Channel"
                  all="All channels"
                  total={videos.length}
                  items={ytChannelCounts}
                  value={resultChannelFilter}
                  onChange={setResultChannelFilter}
                />
              )}
              <div className="text-sm">{ytSearchUrl && <OutLink href={ytSearchUrl}>Search all of YouTube</OutLink>}</div>
              {channelLinks.length > 0 && (
                <details className="text-sm">
                  <summary className="w-fit underline decoration-line-strong underline-offset-4">Search one channel on YouTube</summary>
                  <ul className="mt-2 max-h-60 space-y-1.5 overflow-y-auto [scrollbar-width:thin]">
                    {channelLinks.map((c) => (
                      <li key={c.id}>
                        <OutLink href={c.search_url}>{c.label}</OutLink>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </aside>
            <div className="min-w-0 flex-1 space-y-4">
              <ResultBar
                note={note}
                groupLabel="Group by channel"
                grouped={ytViewLayout === 'grouped'}
                onGrouped={(on) => setYtViewLayout(on ? 'grouped' : 'grid')}
              />
              {ytViewLayout === 'grid' ? (
                <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">{filteredVideos.map((v) => renderVideo(v))}</div>
              ) : (
                groupedVideosByChannel.map((group) => (
                  <section key={group.id} className="space-y-3">
                    <h2 className="text-base font-semibold">
                      <bdi>{group.label}</bdi>
                    </h2>
                    <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">{group.items.map((v) => renderVideo(v, false))}</div>
                  </section>
                ))
              )}
            </div>
          </div>
        ) : (
          <section className="space-y-4">
            {note && <p className="text-sm text-ink-2">{note}</p>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {channelLinks.length > 8 && (
                <input
                  type="search"
                  className="field max-w-64"
                  aria-label="Filter channels"
                  placeholder="Filter channels"
                  value={ytLinkFilter}
                  onChange={(e) => setYtLinkFilter(e.target.value)}
                />
              )}
              {ytSearchUrl && <OutLink href={ytSearchUrl}>Search all of YouTube</OutLink>}
            </div>
            {channelLinks.length > 0 && filteredChannelLinks.length === 0 && <p className="hint">No channel has that name.</p>}
            <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {filteredChannelLinks.map((c) => (
                <li key={c.id} className="border-b border-line">
                  <a href={c.search_url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 py-3 text-sm hover:text-accent-ink">
                    <bdi className="truncate">{c.label}</bdi>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}

      {showPicker && (
        <PickerDialog
          title="Choose sites"
          filterLabel="Filter sites"
          items={pickerSites}
          chosen={chosenSites}
          onChange={setSelectedSites}
          onEdit={() => {
            setShowPicker(false);
            openManager('sites');
          }}
          onClose={() => setShowPicker(false)}
        />
      )}

      {showChannelPicker && (
        <PickerDialog
          title="Choose channels"
          filterLabel="Filter channels"
          items={enabledChannels}
          chosen={selectedChannels}
          onChange={setSelectedChannels}
          hint={apis.youtube_api ? 'Only the first 6 are searched at once, to stay within YouTube’s daily limit.' : undefined}
          onEdit={() => {
            setShowChannelPicker(false);
            openManager('channels');
          }}
          onClose={() => setShowChannelPicker(false)}
        />
      )}

      {showDbManager && (
        <Dialog title="Sites and channels" className="dialog-3xl" onClose={() => setShowDbManager(false)}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Choices
                label="List to edit"
                hideLabel
                value={dbTab}
                options={[
                  { value: 'sites', label: 'Websites' },
                  { value: 'channels', label: 'YouTube channels' },
                ]}
                onChange={setDbTab}
              />
              <button type="button" className="btn btn-quiet" title="Yours are kept" onClick={() => void handleResetDefaults()}>
                Restore the original lists
              </button>
            </div>

            {dbTab === 'sites' ? (
              <form onSubmit={handleAddSite} className="flex flex-wrap items-end gap-2">
                <input className="field min-w-44 flex-1" required aria-label="Website address" placeholder="example.com" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} />
                <input className="field min-w-36 flex-1" aria-label="Name, optional" placeholder="Name, optional" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
                <LangSelect value={newLang} onChange={setNewLang} />
                <button type="submit" className="btn btn-primary">Add site</button>
              </form>
            ) : (
              <form onSubmit={handleAddChannel} className="flex flex-wrap items-end gap-2">
                <input className="field min-w-52 flex-1" required aria-label="Channel link or ID" placeholder="Channel link or ID" value={newChanInput} onChange={(e) => setNewChanInput(e.target.value)} />
                <input className="field min-w-36 flex-1" aria-label="Name" placeholder="Name" value={newChanLabel} onChange={(e) => setNewChanLabel(e.target.value)} />
                <button type="submit" className="btn btn-primary">Add channel</button>
              </form>
            )}

            <div>
              <input type="search" className="field" aria-label="Filter the list" placeholder="Filter the list" value={dbFilter} onChange={(e) => setDbFilter(e.target.value)} />
              <ul className="mt-2 max-h-[45vh] divide-y divide-line overflow-y-auto [scrollbar-width:thin]">
                {dbTab === 'sites'
                  ? managedSites.map((s) => (
                      <li key={s.domain} className="py-2">
                        {editingSite === s.domain ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <input className="field min-w-40 flex-1" aria-label="Website address" value={editSiteDomain} onChange={(e) => setEditSiteDomain(e.target.value)} />
                            <input className="field min-w-36 flex-1" aria-label="Name" value={editSiteLabel} onChange={(e) => setEditSiteLabel(e.target.value)} />
                            <LangSelect value={editSiteLang} onChange={setEditSiteLang} />
                            <button type="button" className="btn" onClick={() => void handleSaveSiteEdit(s.domain)}>Save</button>
                            <button type="button" className="btn btn-quiet" onClick={() => setEditingSite(null)}>Cancel</button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
                              <input type="checkbox" checked={s.enabled} onChange={() => void handleToggleSiteEnabled(s)} />
                              <bdi className="truncate">{s.label}</bdi>
                              {s.label !== s.domain && <span className="truncate text-ink-3">{s.domain}</span>}
                            </label>
                            <RowActions
                              name={s.label}
                              onEdit={() => {
                                setEditingSite(s.domain);
                                setEditSiteDomain(s.domain);
                                setEditSiteLabel(s.label);
                                setEditSiteLang(s.lang);
                              }}
                              onDelete={() => void handleDeleteSite(s.domain)}
                            />
                          </div>
                        )}
                      </li>
                    ))
                  : managedChannels.map((c) => (
                      <li key={c.id} className="py-2">
                        {editingChan === c.id ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <input className="field min-w-36 flex-1" aria-label="Name" value={editChanLabel} onChange={(e) => setEditChanLabel(e.target.value)} />
                            <input className="field min-w-52 flex-1" aria-label="Channel link or ID" value={editChanId} onChange={(e) => setEditChanId(e.target.value)} />
                            <button type="button" className="btn" onClick={() => void handleSaveChanEdit(c.id)}>Save</button>
                            <button type="button" className="btn btn-quiet" onClick={() => setEditingChan(null)}>Cancel</button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <span className="min-w-0 truncate text-sm" title={c.id}>
                              <bdi>{c.label}</bdi>
                            </span>
                            <RowActions
                              name={c.label}
                              onEdit={() => {
                                setEditingChan(c.id);
                                setEditChanId(c.id);
                                setEditChanLabel(c.label);
                              }}
                              onDelete={() => void handleDeleteChannel(c.id)}
                            />
                          </div>
                        )}
                      </li>
                    ))}
              </ul>
            </div>
          </div>
        </Dialog>
      )}

      {showApiModal && (
        <Dialog title="API keys" className="dialog-md" onClose={() => setShowApiModal(false)}>
          <form onSubmit={handleSaveApiKeys} className="space-y-5">
            <p className="text-sm text-ink-2">Searching websites works without a key. Keys are kept on this computer.</p>
            <KeyField
              label="Tavily key"
              hint={<>Finds more, and can summarise. 1,000 free searches a month. <OutLink href="https://app.tavily.com">Get a key</OutLink></>}
              saved={apis.tavily_api_key_set}
              value={kTavily}
              onChange={setKTavily}
              onRemove={() => void clearApiKeys(['tavily_api_key'])}
            />
            <KeyField
              label="YouTube key"
              hint="A YouTube Data API v3 key. Shows videos here, so you can watch and import them."
              saved={apis.youtube_api_key_set}
              value={kYt}
              onChange={setKYt}
              onRemove={() => void clearApiKeys(['youtube_api_key'])}
            />
            {(apis.google_cse_api_key_set || apis.search_engine_id_ar_set || apis.search_engine_id_en_set) && (
              <p className="text-sm text-ink-2">
                Your Google Custom Search keys are not used here.{' '}
                <button type="button" className="link" onClick={() => void clearApiKeys(['google_cse_api_key', 'search_engine_id_ar', 'search_engine_id_en'])}>
                  Remove them
                </button>
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={savingKeys || !(kTavily.trim() || kYt.trim())}>
              Save keys
            </button>
          </form>
        </Dialog>
      )}

      {activeVideo && (
        <Dialog title={activeVideo.title} className="dialog-3xl" onClose={() => setActiveVideo(null)}>
          <div className="space-y-4">
            <iframe
              title={activeVideo.title}
              src={`https://www.youtube.com/embed/${activeVideo.video_id}?autoplay=1`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="aspect-video w-full bg-black"
            />
            <VideoFacts video={activeVideo} showChannel />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                className="btn btn-primary"
                disabled={importingVideoId === activeVideo.video_id}
                onClick={() => void handleImportVideo(activeVideo)}
              >
                {importingVideoId === activeVideo.video_id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Import as a lecture
              </button>
              <button type="button" className="link text-sm" onClick={() => copyText(activeVideo.url, 'Link copied.')}>
                Copy link
              </button>
              <span className="text-sm">
                <OutLink href={activeVideo.url}>YouTube</OutLink>
              </span>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
