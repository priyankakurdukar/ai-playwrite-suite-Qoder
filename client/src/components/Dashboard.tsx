import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { scenariosApi, workflowsApi } from '../services/api';
import { Plus, Play, CheckCircle, XCircle, Clock, FileText } from 'lucide-react';
import clsx from 'clsx';

export default function Dashboard() {
  const { data: scenarios, isLoading: scenariosLoading } = useQuery({
    queryKey: ['scenarios'],
    queryFn: scenariosApi.list,
  });

  const { data: workflows, isLoading: workflowsLoading } = useQuery({
    queryKey: ['workflows'],
    queryFn: workflowsApi.list,
  });

  const stats = scenarios ? {
    total: scenarios.length,
    draft: scenarios.filter(s => s.status === 'draft').length,
    approved: scenarios.filter(s => s.status === 'approved').length,
    completed: scenarios.filter(s => s.status === 'completed').length,
    failed: scenarios.filter(s => s.status === 'failed').length,
  } : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <Link to="/scenarios/new" className="btn btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" />
          New Scenario
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <div className="card">
          <p className="text-sm text-gray-500">Total Scenarios</p>
          <p className="text-3xl font-bold text-gray-900">{stats?.total ?? '-'}</p>
        </div>
        <div className="card">
          <p className="text-sm text-gray-500">Draft</p>
          <p className="text-3xl font-bold text-yellow-600">{stats?.draft ?? '-'}</p>
        </div>
        <div className="card">
          <p className="text-sm text-gray-500">Approved</p>
          <p className="text-3xl font-bold text-blue-600">{stats?.approved ?? '-'}</p>
        </div>
        <div className="card">
          <p className="text-sm text-gray-500">Completed</p>
          <p className="text-3xl font-bold text-green-600">{stats?.completed ?? '-'}</p>
        </div>
        <div className="card">
          <p className="text-sm text-gray-500">Failed</p>
          <p className="text-3xl font-bold text-red-600">{stats?.failed ?? '-'}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Scenarios */}
        <div className="card">
          <h2 className="text-lg font-semibold mb-4">Recent Scenarios</h2>
          {scenariosLoading ? (
            <p className="text-gray-500">Loading...</p>
          ) : scenarios && scenarios.length > 0 ? (
            <div className="space-y-3">
              {scenarios.slice(0, 5).map((scenario) => (
                <Link
                  key={scenario.id}
                  to={`/scenarios/${scenario.id}`}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <FileText className="w-5 h-5 text-gray-400" />
                    <div>
                      <p className="font-medium text-gray-900">{scenario.title}</p>
                      <p className="text-sm text-gray-500">{scenario.workflowName}</p>
                    </div>
                  </div>
                  <StatusBadge status={scenario.status} />
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-gray-500">No scenarios yet. Create your first one!</p>
          )}
        </div>

        {/* Available Workflows */}
        <div className="card">
          <h2 className="text-lg font-semibold mb-4">Available Workflows</h2>
          {workflowsLoading ? (
            <p className="text-gray-500">Loading...</p>
          ) : workflows && workflows.length > 0 ? (
            <div className="space-y-3">
              {workflows.map((workflow) => (
                <div
                  key={workflow.name}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                >
                  <div>
                    <p className="font-medium text-gray-900">{workflow.name}</p>
                    <p className="text-sm text-gray-500">{workflow.description}</p>
                  </div>
                  <span className="text-sm text-gray-400">
                    {workflow.stageCount} stages
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500">No workflows found.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { icon: typeof CheckCircle; className: string }> = {
    draft: { icon: Clock, className: 'status-pending' },
    reviewed: { icon: FileText, className: 'status-pending' },
    approved: { icon: Play, className: 'status-running' },
    running: { icon: Play, className: 'status-running' },
    completed: { icon: CheckCircle, className: 'status-pass' },
    failed: { icon: XCircle, className: 'status-fail' },
  };

  const { icon: Icon, className } = config[status] || config.draft;

  return (
    <span className={clsx('flex items-center gap-1', className)}>
      <Icon className="w-3 h-3" />
      {status}
    </span>
  );
}
