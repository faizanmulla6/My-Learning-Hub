import { Suspense, lazy, useEffect, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Brain,
  CalendarCheck,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Library,
  ListVideo,
  LogIn,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  User,
  X,
} from 'lucide-react';
import { api, setAuthToken } from './api';
import { applyFontPreferences } from './fontPrefs';
import { AuthModal } from './components/AuthModal';
import { DashboardView, type AppView } from './components/DashboardView';
import type { AppSettings, Lecture, UserAccount } from './types';

import { SetupWizard } from './components/SetupWizard';
import { BackupPanel } from './components/BackupPanel';
import { MatnConverter } from './components/MatnConverter';
import { useSubjects } from './components/SubjectPicker';

const StudyPlanView = lazy(() =>
  import('./components/StudyPlanView').then((m) => ({ default: m.StudyPlanView }))
);
const BooksView = lazy(() =>
  import('./components/BooksView').then((m) => ({ default: m.BooksView }))
);
const HifzView = lazy(() =>
  import('./components/HifzView').then((m) => ({ default: m.HifzView }))
);
const SourcesView = lazy(() =>
  import('./components/SourcesView').then((m) => ({ default: m.SourcesView }))
);

const CoursesView = lazy(() =>
  import('./components/CoursesView').then((m) => ({ default: m.CoursesView }))
);
const ImportModule = lazy(() =>
  import('./components/ImportModule').then((m) => ({ default: m.ImportModule }))
);
const KnowledgeLibrary = lazy(() =>
  import('./components/KnowledgeLibrary').then((m) => ({ default: m.KnowledgeLibrary }))
);
const LectureStudio = lazy(() =>
  import('./components/LectureStudio').then((m) => ({ default: m.LectureStudio }))
);
const RevisionProgress = lazy(() =>
  import('./components/RevisionProgress').then((m) => ({ default: m.RevisionProgress }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

export function App() {
  const [view, setView] = useState<AppView>('dashboard');
  const [activeLectureId, setActiveLectureId] = useState<number | null>(null);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [subjectNav, setSubjectNav] = useState('All');
  const { subjects, reload: reloadSubjects } = useSubjects();
  useEffect(reloadSubjects, [lectures, view, reloadSubjects]);

  const refreshLectures = async () => {
    const list = await api.listLectures();
    setLectures(list);
  };

  useEffect(() => {
    api.authMe().then((res) => setUser(res.user)).catch(() => {});
    refreshLectures().catch(() => {});
    api.getSettings()
      .then((s) => {
        setSettings(s);
        applyFontPreferences(s.font_preferences);
        setShowSetup(!s.setup_completed);
      })
      .catch(() => {});
  }, []);

  const openLecture = (id: number) => {
    setActiveLectureId(id);
    setView('studio');
  };

  const activeProviderLabel =
    settings?.providers?.[settings.active_provider]?.label ||
    settings?.active_provider ||
    'Configure AI';

  const navItems: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'courses', label: 'Academic', icon: ListVideo },
    { id: 'books', label: 'Books Library', icon: BookMarked },
    { id: 'hifz', label: 'Hifz & Mutoon', icon: Brain },
    { id: 'converter', label: 'PDF to Mutoon', icon: BookOpen },
    { id: 'sources', label: 'Islamic Sources', icon: Library },
    { id: 'study_plan', label: 'Study Plan', icon: CalendarCheck },
    { id: 'import', label: 'YouTube Import', icon: PlusCircle },
    { id: 'library', label: 'Knowledge Library', icon: BookOpen },
    { id: 'flashcards', label: 'Flashcards', icon: Layers },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="flex min-h-screen bg-[#f7f8fa] text-slate-900">
      {/* Full-Height Left Navigation Sidebar */}
      <aside className="no-print hidden h-screen sticky top-0 w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <button
          onClick={() => setView('dashboard')}
          className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900">
              My Learning Hub
            </div>
            <div className="text-[11px] text-slate-500">Academic Note Studio</div>
          </div>
        </button>

        <nav className="flex min-h-0 flex-1 flex-col justify-between gap-3 overflow-y-auto p-3">
          <div className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <div key={item.id}>
                <button
                  onClick={() => {
                    if (item.id === 'courses') setSubjectNav('All');
                    setView(item.id);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition ${
                    active
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
                {item.id === 'courses' && view === 'courses' && (
                  <div className="ml-6 mt-1 space-y-0.5 border-l border-slate-100 pl-2">
                    {['All', ...subjects].map((name) => (
                      <button
                        key={name}
                        onClick={() => setSubjectNav(name)}
                        className={`block w-full rounded-lg px-2 py-1 text-left text-xs ${
                          subjectNav === name ? 'bg-blue-50 font-semibold text-blue-700' : 'text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        {name === 'All' ? 'All subjects' : name}
                      </button>
                    ))}
                  </div>
                )}
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
              <div className="font-semibold text-slate-700">AI Provider</div>
              <div className="truncate">{activeProviderLabel}</div>
            </div>

            {user ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <User className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span className="truncate font-semibold text-blue-900">{user.name || user.email}</span>
                </div>
                <button
                  onClick={async () => {
                    await api.authLogout().catch(() => {});
                    setAuthToken('');
                    setUser(null);
                    refreshLectures();
                  }}
                  title="Sign Out"
                  className="text-slate-500 hover:text-rose-600"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowAuthModal(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In / Sign Up
              </button>
            )}
          </div>
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Mobile Header */}
        <header className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <button
            onClick={() => setView('dashboard')}
            className="flex items-center gap-2 font-bold text-sm text-slate-900"
          >
            <GraduationCap className="h-5 w-5 text-blue-600" />
            My Learning Hub
          </button>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setView('courses')}
              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium"
            >
              Academic
            </button>
            <button
              onClick={() => setView('import')}
              className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white"
            >
              + Import
            </button>
            <button
              onClick={() => setShowMobileNav(true)}
              aria-label="Open menu"
              className="rounded-md border border-slate-200 p-1.5"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Mobile Full Navigation Drawer */}
        {showMobileNav && (
          <div className="no-print fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div className="fixed inset-0 bg-slate-900/40" onClick={() => setShowMobileNav(false)} />
            <aside className="relative z-10 flex h-full w-64 flex-col bg-white p-4 shadow-xl">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-sm font-bold text-slate-900">My Learning Hub</span>
                <button onClick={() => setShowMobileNav(false)} aria-label="Close menu" className="rounded-md p-1 text-slate-500 hover:bg-slate-100">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = view === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (item.id === 'courses') setSubjectNav('All');
                        setView(item.id);
                        setShowMobileNav(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition ${
                        active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        <main className="flex-1 p-5 md:p-6 overflow-y-auto">
          {view === 'dashboard' && (
            <DashboardView
              lectures={lectures}
              activeProviderLabel={activeProviderLabel}
              onNavigate={setView}
              onOpenLecture={openLecture}
            />
          )}

          <Suspense
            fallback={
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                Loading view...
              </div>
            }
          >
            {view === 'courses' && (
              <CoursesView
                key={subjectNav}
                initialSubject={subjectNav}
                lectures={lectures}
                onOpenLecture={openLecture}
                onGoImport={() => setView('import')}
                onUpdated={refreshLectures}
              />
            )}

            {view === 'converter' && <MatnConverter />}

            {view === 'import' && (
              <ImportModule
                defaultLanguage={settings?.default_output_language || 'English'}
                onOpenLecture={openLecture}
                onImported={refreshLectures}
              />
            )}

            {view === 'library' && (
              <KnowledgeLibrary
                onOpenLecture={openLecture}
                onGoImport={() => setView('import')}
              />
            )}

            {view === 'studio' && activeLectureId !== null && (
              <LectureStudio
                lectureId={activeLectureId}
                allLectures={lectures}
                onBack={() => setView('courses')}
                onOpenLecture={openLecture}
                onUpdated={refreshLectures}
                onOpenSettings={() => setView('settings')}
              />
            )}

            {view === 'flashcards' && (
              <RevisionProgress
                initialMode="flashcards"
                onOpenLecture={openLecture}
              />
            )}

            {view === 'study_plan' && (
              <StudyPlanView lectures={lectures} onOpenLecture={openLecture} />
            )}

            {view === 'books' && <BooksView />}

            {view === 'hifz' && <HifzView />}

            {view === 'sources' && <SourcesView onGoBooks={() => setView('books')} />}

            {view === 'settings' && <BackupPanel />}

            {view === 'settings' && (
              <button
                onClick={() => setShowSetup(true)}
                className="mb-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700"
              >
                Run setup guide
              </button>
            )}

            {view === 'settings' && (
              <SettingsView
                onSaved={(s) => {
                  setSettings(s);
                  applyFontPreferences(s.font_preferences);
                }}
                onDataReset={refreshLectures}
              />
            )}
          </Suspense>
        </main>
      </div>

      {showSetup && settings && (
        <SetupWizard
          settings={settings}
          onDone={(s) => {
            setSettings(s);
            setShowSetup(false);
            setView('dashboard');
          }}
        />
      )}

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(u) => {
            setUser(u);
            refreshLectures();
          }}
        />
      )}
    </div>
  );
}

export default App;
