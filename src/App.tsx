import { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { SoloSignPage } from './pages/SoloSignPage';
import { CreateInvitePage } from './pages/CreateInvitePage';
import { SignPage } from './pages/SignPage';
import { ManagePage } from './pages/ManagePage';
import { fetchHealth } from './lib/api';

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [maxPdfMb, setMaxPdfMb] = useState(25);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    fetchHealth()
      .then((h) => setMaxPdfMb(h.maxPdfMb))
      .catch(() => {});
  }, []);

  const navigate = (path: string, initialFile?: File) => {
    setPendingFile(initialFile ?? null);
    if (path !== window.location.pathname) {
      window.history.pushState({}, '', path);
    }
    setPathname(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const signMatch = /^\/sign\/([^/]+)\/?$/.exec(pathname);
  const manageMatch = /^\/status\/([^/]+)\/?$/.exec(pathname);

  let content: React.ReactNode;
  if (signMatch) {
    content = <SignPage token={decodeURIComponent(signMatch[1])} onNavigate={navigate} />;
  } else if (manageMatch) {
    content = <ManagePage manageToken={decodeURIComponent(manageMatch[1])} onNavigate={navigate} />;
  } else if (pathname.startsWith('/allekirjoita')) {
    content = <SoloSignPage onNavigate={navigate} initialFile={pendingFile} maxPdfMb={maxPdfMb} />;
  } else if (pathname.startsWith('/laheta')) {
    content = <CreateInvitePage onNavigate={navigate} initialFile={pendingFile} maxPdfMb={maxPdfMb} />;
  } else {
    content = <HomePage onNavigate={navigate} maxPdfMb={maxPdfMb} />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F8F9]">
      <Header currentPath={pathname} onNavigate={(p) => navigate(p)} />
      <main className="flex-1">{content}</main>
      <Footer />
    </div>
  );
}

export default App;
