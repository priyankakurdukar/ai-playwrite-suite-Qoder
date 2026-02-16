import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { scenariosApi, cucumberApi } from '../../services/api';
import { 
  Play, 
  FileCode, 
  CheckCircle, 
  Clock, 
  ChevronRight,
  Sparkles,
  Download,
  Loader2
} from 'lucide-react';
import clsx from 'clsx';

export default function ScenarioDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: scenario, isLoading } = useQuery({
    queryKey: ['scenario', id],
    queryFn: () => scenariosApi.get(id!),
    enabled: !!id,
  });

  const approveMutation = useMutation({
    mutationFn: () => scenariosApi.updateStatus(id!, 'approved'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['scenario', id] }),
  });

  const enhanceMutation = useMutation({
    mutationFn: () => scenariosApi.enhance(id!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['scenario', id] }),
  });

  const generateCucumberMutation = useMutation({
    mutationFn: () => cucumberApi.generate(id!),
  });

  if (isLoading) {
    return <div className="text-center py-8">Loading scenario...</div>;
  }

  if (!scenario) {
    return <div className="text-center py-8">Scenario not found</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{scenario.title}</h1>
          <p className="text-gray-500 mt-1">{scenario.description}</p>
          <div className="flex items-center gap-4 mt-2 text-sm text-gray-500">
            <span>Workflow: {scenario.workflowName}</span>
            <span>Status: <StatusBadge status={scenario.status} /></span>
          </div>
        </div>
        <div className="flex gap-2">
          {scenario.status === 'draft' && (
            <button
              onClick={() => approveMutation.mutate()}
              disabled={approveMutation.isPending}
              className="btn btn-secondary"
            >
              Approve for Testing
            </button>
          )}
          {(scenario.status === 'approved' || scenario.status === 'completed' || scenario.status === 'failed') && (
            <Link to={`/scenarios/${id}/run`} className="btn btn-primary flex items-center gap-2">
              <Play className="w-4 h-4" />
              Run Dry Run
            </Link>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <button
          onClick={() => enhanceMutation.mutate()}
          disabled={enhanceMutation.isPending}
          className="btn btn-secondary flex items-center gap-2"
        >
          {enhanceMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Enhance with AI
        </button>
        <button
          onClick={() => generateCucumberMutation.mutate()}
          disabled={generateCucumberMutation.isPending}
          className="btn btn-secondary flex items-center gap-2"
        >
          {generateCucumberMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCode className="w-4 h-4" />}
          Generate Cucumber
        </button>
        <Link to={`/results/${id}`} className="btn btn-secondary flex items-center gap-2">
          <Download className="w-4 h-4" />
          View Results
        </Link>
      </div>

      {/* Stages */}
      <div className="card">
        <h2 className="text-lg font-semibold mb-4">Workflow Stages ({scenario.stages.length})</h2>
        <div className="space-y-4">
          {scenario.stages.sort((a, b) => a.order - b.order).map((stage, index) => (
            <div key={index} className="border rounded-lg p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-sm font-medium">
                  {stage.order}
                </span>
                <h3 className="font-medium">{stage.name}</h3>
              </div>
              <p className="text-sm text-gray-500 mb-3">{stage.description}</p>
              
              {stage.steps.length > 0 && (
                <div className="mt-2">
                  <p className="text-xs font-medium text-gray-400 uppercase mb-2">Steps ({stage.steps.length})</p>
                  <div className="space-y-1">
                    {stage.steps.slice(0, 3).map((step, stepIdx) => (
                      <div key={stepIdx} className="flex items-center gap-2 text-sm">
                        <ChevronRight className="w-3 h-3 text-gray-400" />
                        <span className={clsx(step.isGlue42Action && 'text-purple-600')}>
                          {step.action}: {step.target}
                        </span>
                      </div>
                    ))}
                    {stage.steps.length > 3 && (
                      <p className="text-xs text-gray-400 pl-5">+{stage.steps.length - 3} more steps</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Acceptance Criteria */}
      <div className="card">
        <h2 className="text-lg font-semibold mb-4">Acceptance Criteria ({scenario.acceptanceCriteria.length})</h2>
        <div className="space-y-3">
          {scenario.acceptanceCriteria.map((ac) => (
            <div key={ac.id} className="border rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-700">{ac.id}</span>
                <PriorityBadge priority={ac.priority} />
              </div>
              <div className="space-y-1 text-sm">
                <p><span className="text-gray-500">Given:</span> {ac.given}</p>
                <p><span className="text-gray-500">When:</span> {ac.when}</p>
                <p><span className="text-gray-500">Then:</span> {ac.then}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Data Requirements */}
      {scenario.dataRequirements.length > 0 && (
        <div className="card">
          <h2 className="text-lg font-semibold mb-4">Data Requirements</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2">Field</th>
                <th className="text-left py-2">Type</th>
                <th className="text-left py-2">Description</th>
                <th className="text-left py-2">Editable</th>
              </tr>
            </thead>
            <tbody>
              {scenario.dataRequirements.map((req, idx) => (
                <tr key={idx} className="border-b">
                  <td className="py-2 font-medium">{req.field}</td>
                  <td className="py-2">
                    <span className={clsx(
                      'px-2 py-0.5 rounded text-xs',
                      req.type === 'referential' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'
                    )}>
                      {req.type}
                    </span>
                  </td>
                  <td className="py-2 text-gray-500">{req.description}</td>
                  <td className="py-2">{req.editable ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    draft: 'bg-yellow-100 text-yellow-700',
    reviewed: 'bg-blue-100 text-blue-700',
    approved: 'bg-green-100 text-green-700',
    running: 'bg-blue-100 text-blue-700',
    completed: 'bg-green-100 text-green-700',
    failed: 'bg-red-100 text-red-700',
  };

  return (
    <span className={clsx('px-2 py-0.5 rounded text-xs font-medium', colors[status])}>
      {status}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const colors: Record<string, string> = {
    critical: 'bg-red-100 text-red-700',
    high: 'bg-orange-100 text-orange-700',
    medium: 'bg-yellow-100 text-yellow-700',
    low: 'bg-gray-100 text-gray-700',
  };

  return (
    <span className={clsx('px-2 py-0.5 rounded text-xs font-medium', colors[priority])}>
      {priority}
    </span>
  );
}
