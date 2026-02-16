import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout/Layout';
import Dashboard from './components/Dashboard';
import ScenarioBuilder from './components/ScenarioBuilder/ScenarioBuilder';
import ScenarioDetail from './components/ScenarioBuilder/ScenarioDetail';
import DryRunMonitor from './components/DryRunMonitor/DryRunMonitor';
import ResultsViewer from './components/ResultsViewer/ResultsViewer';

function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/scenarios/new" element={<ScenarioBuilder />} />
        <Route path="/scenarios/:id" element={<ScenarioDetail />} />
        <Route path="/scenarios/:id/run" element={<DryRunMonitor />} />
        <Route path="/results/:scenarioId" element={<ResultsViewer />} />
      </Routes>
    </Layout>
  );
}

export default App;
