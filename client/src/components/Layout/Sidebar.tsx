import { Link, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  FileText, 
  Play, 
  BarChart3,
  Settings,
  Database
} from 'lucide-react';
import clsx from 'clsx';

const navItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/scenarios/new', label: 'New Scenario', icon: FileText },
  { path: '/results', label: 'Results', icon: BarChart3 },
];

export default function Sidebar() {
  const location = useLocation();

  return (
    <aside className="w-64 bg-gray-900 text-white flex flex-col">
      <div className="p-4 border-b border-gray-700">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Play className="w-6 h-6 text-primary-400" />
          AI Test Suite
        </h1>
        <p className="text-xs text-gray-400 mt-1">Playwright + Glue42</p>
      </div>

      <nav className="flex-1 p-4">
        <ul className="space-y-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            
            return (
              <li key={item.path}>
                <Link
                  to={item.path}
                  className={clsx(
                    'flex items-center gap-3 px-3 py-2 rounded-md transition-colors',
                    isActive 
                      ? 'bg-primary-600 text-white' 
                      : 'text-gray-300 hover:bg-gray-800 hover:text-white'
                  )}
                >
                  <Icon className="w-5 h-5" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-8 pt-4 border-t border-gray-700">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            Quick Links
          </h3>
          <ul className="space-y-1">
            <li>
              <a href="/api/health" target="_blank" className="flex items-center gap-2 px-3 py-2 text-sm text-gray-400 hover:text-white">
                <Database className="w-4 h-4" />
                API Health
              </a>
            </li>
            <li>
              <Link to="/settings" className="flex items-center gap-2 px-3 py-2 text-sm text-gray-400 hover:text-white">
                <Settings className="w-4 h-4" />
                Settings
              </Link>
            </li>
          </ul>
        </div>
      </nav>

      <div className="p-4 border-t border-gray-700 text-xs text-gray-500">
        <p>v1.0.0</p>
        <p>Ollama + Cucumber</p>
      </div>
    </aside>
  );
}
