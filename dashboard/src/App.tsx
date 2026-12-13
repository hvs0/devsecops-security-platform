import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import OverviewPage from './pages/OverviewPage';
import PipelinePage from './pages/PipelinePage';
import GatesPage from './pages/GatesPage';
import FindingsPage from './pages/FindingsPage';
import ArchitecturePage from './pages/ArchitecturePage';
import DocsPage from './pages/DocsPage';

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/pipeline" element={<PipelinePage />} />
        <Route path="/gates" element={<GatesPage />} />
        <Route path="/findings" element={<FindingsPage />} />
        <Route path="/architecture" element={<ArchitecturePage />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route
          path="*"
          element={<p className="text-sm text-console-muted">Page not found. Use the navigation to pick a page.</p>}
        />
      </Routes>
    </Layout>
  );
}
