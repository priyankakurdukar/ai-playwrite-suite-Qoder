import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { scenariosApi, DryRunResult } from '../../services/api';
import { useWebSocket } from '../../hooks/useWebSocket';
import { 
  Play, 
  CheckCircle, 
  XCircle, 
  Clock, 
  Loader2,
  ChevronDown,
  ChevronRight,
  ArrowLeft
} from 'lucide-react';
import clsx from 'clsx';

export default function DryRunMonitor() {
  const { id } = useParams<{ id: string }>();
  const { messages, subscribe, clearMessages } = useWebSocket();
  const [result, setResult] = useState<DryRunResult | null>(null);
  const [expandedStages, setExpandedStages] = useState<Set<string>>(new Set());
  const [options, setOptions] = useState({
    headless: true,
    mockGlue: true,
  });

  const { data: scenario } = useQuery({
    queryKey: ['scenario', id],
    queryFn: () => scenariosApi.get(id!),
    enabled: !!id,
  });

  const dryRunMutation = useMutation({
    mutationFn: () => scenariosApi.dryRun(id!, options),
    onSuccess: (data) => {
      setResult(data);
    },
  });

  useEffect(() => {
    if (id) {
      subscribe(id);
      clearMessages();
    }
  }, [id, subscribe, clearMessages]);

  // Get current status from WebSocket messages
  const currentStage = messages.filter(m => m.type === 'dryrun:stage').pop()?.data;
  const currentStep = messages.filter(m => m.type === 'dryrun:step').pop()?.data;
  const isRunning = dryRunMutation.isPending;

  const toggleStage = (stageName: string) => {
    const newExpanded = new Set(expandedStages);
    if (newExpanded.has(stageName)) {
      newExpanded.delete(stageName);
    } else {
      newExpanded.add(stageName);
    }
    setExpandedStages(newExpanded);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link to={`/scenarios/${id}`} className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dry Run Execution</h1>
          <p className="text-gray-500">{scenario?.title}</p>
        </div>
      </div>

      {/* Options & Run Button */}
      <div className="card">
        <h2 className="text-lg font-semibold mb-4">Execution Options</h2>
        <div className="flex items-center gap-6 mb-4">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={options.headless}
              onChange={(e) => setOptions({ ...options, headless: e.target.checked })}
              className="rounded"
            />
            <span className="text-sm">Headless Mode</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={options.mockGlue}
              onChange={(e) => setOptions({ ...options, mockGlue: e.target.checked })}
              className="rounded"
            />
            <span className="text-sm">Mock Glue42</span>
          </label>
        </div>
        <button
          onClick={() => dryRunMutation.mutate()}
          disabled={isRunning}
          className="btn btn-primary flex items-center gap-2"
        >
          {isRunning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Running...
            </>
          ) : (
            <>
              <Play className="w-4 h-4" />
              Start Dry Run
            </>
          )}
        </button>
      </div>

      {/* Live Progress */}
      {isRunning && (
        <div className="card">
          <h2 className="text-lg font-semibold mb-4">Live Progress</h2>
          {currentStage && (
            <div className="mb-4">
              <p className="text-sm text-gray-500">Current Stage:</p>
              <p className="font-medium">{currentStage.stageName}</p>
            </div>
          )}
          {currentStep && (
            <div className="bg-gray-50 p-4 rounded-lg">
              <p className="text-sm text-gray-500">Current Step:</p>
              <p className="font-medium">{currentStep.action}: {currentStep.target}</p>
              <p className="text-sm text-gray-500 mt-2">Expected: {currentStep.expected}</p>
            </div>
          )}
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">Results</h2>
            <StatusBadge status={result.overallStatus} />
          </div>

          {/* Summary */}
          <div className="grid grid-cols-4 gap-4 mb-6">
            <div className="bg-gray-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold">{result.summary.totalStages}</p>
              <p className="text-sm text-gray-500">Total Stages</p>
            </div>
            <div className="bg-green-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold text-green-600">{result.summary.passedStages}</p>
              <p className="text-sm text-gray-500">Passed</p>
            </div>
            <div className="bg-red-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold text-red-600">{result.summary.failedStages}</p>
              <p className="text-sm text-gray-500">Failed</p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg text-center">
              <p className="text-2xl font-bold">{Math.round(result.summary.duration / 1000)}s</p>
              <p className="text-sm text-gray-500">Duration</p>
            </div>
          </div>

          {/* Stage Details */}
          <div className="space-y-2">
            {result.stageResults.map((stage) => (
              <div key={stage.stageName} className="border rounded-lg">
                <button
                  onClick={() => toggleStage(stage.stageName)}
                  className="w-full flex items-center justify-between p-4 hover:bg-gray-50"
                >
                  <div className="flex items-center gap-3">
                    {expandedStages.has(stage.stageName) ? (
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-gray-400" />
                    )}
                    <StepStatusIcon status={stage.status} />
                    <span className="font-medium">{stage.stageName}</span>
                  </div>
                  <span className="text-sm text-gray-500">{stage.duration}ms</span>
                </button>
                
                {expandedStages.has(stage.stageName) && (
                  <div className="border-t px-4 py-2 bg-gray-50">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-gray-500">
                          <th className="py-1">#</th>
                          <th className="py-1">Action</th>
                          <th className="py-1">Expected</th>
                          <th className="py-1">Actual</th>
                          <th className="py-1">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stage.stepResults.map((step) => (
                          <tr key={step.stepOrder} className="border-t">
                            <td className="py-2">{step.stepOrder}</td>
                            <td className="py-2">{step.action}</td>
                            <td className="py-2 max-w-[200px] truncate">{step.expectedResult}</td>
                            <td className="py-2 max-w-[200px] truncate">{step.actualResult}</td>
                            <td className="py-2">
                              <StepStatusIcon status={step.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {dryRunMutation.isError && (
        <div className="card bg-red-50 border-red-200">
          <p className="text-red-700">
            Error: {(dryRunMutation.error as Error).message}
          </p>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { color: string; text: string }> = {
    pass: { color: 'bg-green-100 text-green-700', text: 'Passed' },
    fail: { color: 'bg-red-100 text-red-700', text: 'Failed' },
    partial: { color: 'bg-yellow-100 text-yellow-700', text: 'Partial' },
  };

  const { color, text } = config[status] || config.partial;

  return (
    <span className={clsx('px-3 py-1 rounded-full text-sm font-medium', color)}>
      {text}
    </span>
  );
}

function StepStatusIcon({ status }: { status: string }) {
  if (status === 'pass') return <CheckCircle className="w-4 h-4 text-green-500" />;
  if (status === 'fail') return <XCircle className="w-4 h-4 text-red-500" />;
  return <Clock className="w-4 h-4 text-yellow-500" />;
}
