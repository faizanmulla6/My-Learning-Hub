import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api, setAuthToken } from './api';
import { refreshProviders, useProviders } from './assistant/provider-store';
import { AuthModal } from './components/AuthModal';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useSubjects } from './components/SubjectPicker';
import { applyFontPreferences } from './fontPrefs';
import { type ApiError, asApiError } from './http';
import { NavigationShell } from './navigation/NavigationShell';
import { readRecent, recentLectures, rememberLecture } from './navigation/recent-lectures';
import { go, useRoute } from './navigation/route';
import { loadSettings, useSettings } from './settings/settings-store';
import { SetupGuide } from './setup/SetupGuide';
import { connectAppearance } from './theme/appearance.ts';
import type { Lecture, ProgressDashboard, UserAccount } from './types';
import { ErrorNotice } from './ui/Notice';

const StudyPlanView = lazy(() => import('./components/StudyPlanView').then((m) => ({ default: m.StudyPlanView })));
const BooksView = lazy(() => import('./components/BooksView').then((m) => ({ default: m.BooksView })));
const HifzView = lazy(() => import('./components/HifzView').then((m) => ({ default: m.HifzView })));
const SourcesView = lazy(() => import('./components/SourcesView').then((m) => ({ default: m.SourcesView })));
const CoursesView = lazy(() => import('./components/CoursesView').then((m) => ({ default: m.CoursesView })));
const ImportModule = lazy(() => import('./components/ImportModule').then((m) => ({ default: m.ImportModule })));
const KnowledgeLibrary = lazy(() => import('./components/KnowledgeLibrary').then((m) => ({ default: m.KnowledgeLibrary })));
const LectureStudio = lazy(() => import('./components/LectureStudio').then((m) => ({ default: m.LectureStudio })));
const MatnConverter = lazy(() => import('./components/MatnConverter').then((m) => ({ default: m.MatnConverter })));
const RevisionProgress = lazy(() => import('./components/RevisionProgress').then((m) => ({ default: m.RevisionProgress })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));

const Loading = () => <p className="py-10 text-center text-xs text-slate-500">Loading...</p>;

export function App() {
  const route = useRoute();
  const { view, detail } = route;
  const { settings } = useSettings();
  const { active } = useProviders();
  const { subjects, reload: reloadSubjects } = useSubjects();
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [progress, setProgress] = useState<ProgressDashboard | null>(null);
  const [recent, setRecent] = useState(readRecent);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [setup, setSetup] = useState(false);
  const [offline, setOffline] = useState<ApiError | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refreshLectures = useCallback(async () => {
    setLectures(await api.listLectures());
  }, []);

  const start = useCallback(async () => {
    setOffline(null);
    try {
      const [saved] = await Promise.all([loadSettings(), refreshLectures(), refreshProviders()]);
      applyFontPreferences(saved.font_preferences);
      setLoaded(true);
      connectAppearance(saved.appearance, (appearance) => api.updateSettings({ appearance: { ...appearance } }));
      setSetup(!saved.setup_completed);
      setUser((await api.authMe()).user);
    } catch (error) {
      setOffline(asApiError(error));
    }
  }, [refreshLectures]);

  useEffect(() => void start(), [start]);

  useEffect(() => {
    reloadSubjects();
    api.getProgressDashboard().then(setProgress, () => {});
  }, [lectures, view, reloadSubjects]);

  const lectureId = view === 'studio' ? Number(detail) : null;
  useEffect(() => {
    if (lectureId !== null) setRecent(rememberLecture(lectureId));
  }, [lectureId]);

  const openLecture = (id: number) => go('studio', id);
  const signOut = async () => {
    await api.authLogout().catch(() => {});
    setAuthToken('');
    setUser(null);
    await start();
  };

  const activeProviderLabel = active
    ? `${active.name}${active.config.model ? ` (${active.config.model})` : ''}`
    : 'Not configured';

  const page = () => {
    switch (view) {
      case 'dashboard':
        return (
          <DashboardView
            lectures={lectures}
            progress={progress}
            activeProviderLabel={activeProviderLabel}
            onNavigate={go}
            onOpenLecture={openLecture}
          />
        );
      case 'courses':
        return (
          <CoursesView
            key={detail}
            initialSubject={detail || 'All'}
            lectures={lectures}
            onOpenLecture={openLecture}
            onGoImport={() => go('import')}
            onUpdated={refreshLectures}
          />
        );
      case 'converter':
        return <MatnConverter />;
      case 'import':
        return (
          <ImportModule
            defaultLanguage={settings?.default_output_language ?? 'English'}
            onOpenLecture={openLecture}
            onImported={refreshLectures}
          />
        );
      case 'library':
        return <KnowledgeLibrary onOpenLecture={openLecture} onGoImport={() => go('import')} />;
      case 'studio':
        return (
          <LectureStudio
            lectureId={Number(detail)}
            allLectures={lectures}
            onBack={() => go('courses')}
            onOpenLecture={openLecture}
            onUpdated={refreshLectures}
            onOpenSettings={(section) => go('settings', section)}
          />
        );
      case 'flashcards':
        return <RevisionProgress initialMode="flashcards" onOpenLecture={openLecture} />;
      case 'study_plan':
        return <StudyPlanView lectures={lectures} onOpenLecture={openLecture} />;
      case 'books':
        return <BooksView />;
      case 'hifz':
        return <HifzView />;
      case 'sources':
        return <SourcesView onGoBooks={() => go('books')} />;
      case 'settings':
        return (
          <SettingsView
            initialSection={detail}
            onSaved={(updated) => applyFontPreferences(updated.font_preferences)}
            onDataReset={refreshLectures}
            onRunSetup={() => setSetup(true)}
          />
        );
    }
  };

  return (
    <>
      <NavigationShell
        route={route}
        lectures={lectures}
        recent={recentLectures(recent, lectures, 3)}
        subjects={subjects}
        progress={progress}
        user={user}
        onSignIn={() => setSigningIn(true)}
        onSignOut={signOut}
      >
        {offline && (
          <div className="mx-auto mb-5 max-w-3xl">
            <ErrorNotice
              error={offline}
              actions={
                <button type="button" className="btn" onClick={start}>
                  Try again
                </button>
              }
            />
          </div>
        )}
        <ErrorBoundary key={`${view}/${view === 'settings' ? '' : detail}`}>
          {loaded ? <Suspense fallback={<Loading />}>{page()}</Suspense> : !offline && <Loading />}
        </ErrorBoundary>
      </NavigationShell>
      {setup && settings && <SetupGuide onClose={() => setSetup(false)} />}
      {signingIn && (
        <AuthModal
          onClose={() => setSigningIn(false)}
          onAuthenticated={(account) => {
            setUser(account);
            void start();
          }}
        />
      )}
    </>
  );
}

export default App;
