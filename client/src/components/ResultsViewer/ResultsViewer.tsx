import { useQuery, useMutation } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { scenariosApi, DryRunResult } from '../../services/api';
import { 
  ArrowLeft, 
  CheckCircle, 
  XCircle, 
  Clock,
  Sparkles,
  Loader2,
  Image,
  Download
} from 'lucide-react';
import clsx from 'clsx';
import { useState } from 'react';

export default function ResultsViewer() {
  const { scenarioId } = useParams<{ scenarioId: string }>();
  const [selectedResult, setSelectedResult] = useState<DryRunResult | null>(null);
  const [analysis, setAnalysis] = useState<any>(null);

  const { data: results, isLoading } = useQuery({
    queryKey: ['results', scenarioId],
    queryFn: () => scenariosApi.getResults(scenarioId!),
    enabled: !!scenarioId,
  });

  const analyzeMutation = useMutation({
    mutationFn: () => scenariosApi.analyze(scenarioId!),
    onSuccess: (data) => setAnalysis(data),
  });

  const latestResult = results?.[0];
  const displayResult = selectedResult || latestResult;

  if (isLoading) {
    return <div className="text-center py-8">Loading results...</div>;
  }

  if (!results || results.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-500 mb-4">No test results found for this scenario.</p>
        <Link to={`/scenarios/${scenarioId}/run`} className="btn btn-primary">
          Run a Test
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link to={`/scenarios/${scenarioId}`} className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Test Results</h1>
          <p className="text-gray-500">{displayResult?.scenarioTitle}</p>
        </div>
        <button
          onClick={() => analyzeMutation.mutate()}
          disabled={analyzeMutation.isPending}
          className="btn btn-secondary flex items-center gap-2"
        >
          {analyzeMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          Analyze with AI
        </button>
      </div>

      {/* Result Selector */}
      {results.length > 1 && (
        <div className="card">
          <h2 className="text-lg font-semibold mb-4">Test History ({results.length} runs)</h2>
          <div className="flex gap-2 flex-wrap">
            {results.map((r, idx) => (
              <button
                key={r.completedAt}
                onClick={() => setSelectedResult(r)}
                className={clsx(
                  'px-3 py-2 rounded-lg text-sm border transition-colors',
                  displayResult?.completedAt === r.completedAt
                    ? 'bg-primary-50 border-primary-300'
                    : 'hover:bg-gray-50'
                )}
              >
                <span className="font-medium">Run #{results.length - idx}</span>
                <span className="block text-xs text-gray-500">
                  {new Date(r.completedAt).toLocaleString()}
                </span>
                <StatusBadge status={r.overallStatus} small />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Summary */}
      {displayResult && (
        <>
          <div className="card">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold">Execution Summary</h2>
                <p className="text-sm text-gray-500">
                  {new Date(displayResult.startedAt).toLocaleString()} - {new Date(displayResult.completedAt).toLocaleString()}
                </p>
              </div>
              <StatusBadge status={displayResult.overallStatus} />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Total Stages" value={displayResult.summary.totalStages} />
              <StatCard label="Passed Stages" value={displayResult.summary.passedStages} color="green" />
              <StatCard label="Failed Stages" value={displayResult.summary.failedStages} color="red" />
              <StatCard label="Duration" value={`${Math.round(displayResult.summary.duration / 1000)}s`} />
              <StatCard label="Total Steps" value={displayResult.summary.totalSteps} />
              <StatCard label="Passed Steps" value={displayResult.summary.passedSteps} color="green" />
              <StatCard label="Failed Steps" value={displayResult.summary.failedSteps} color="red" />
              <StatCard 
                label="Pass Rate" 
                value={`${Math.round((displayResult.summary.passedSteps / displayResult.summary.totalSteps) * 100)}%`} 
              />
            </div>
          </div>

          {/* Stage Results */}
          <div className="card">
            <h2 className="text-lg font-semibold mb-4">Stage Results</h2>
            <div className="space-y-4">
              {displayResult.stageResults.map((stage) => (
                <div key={stage.stageName} className="border rounded-lg overflow-hidden">
                  <div className={clsx(
                    'p-4 flex items-center justify-between',
                    stage.status === 'pass' ? 'bg-green-50' :
                    stage.status === 'fail' ? 'bg-red-50' : 'bg-gray-50'
                  )}>
                    <div className="flex items-center gap-3">
                      <StepStatusIcon status={stage.status} />
                      <div>
                        <p className="font-medium">{stage.stageName}</p>
                        <p className="text-sm text-gray-500">
                          {stage.stepResults.length} steps | {stage.duration}ms
                        </p>
                      </div>
                    </div>
                    {stage.screenshots.length > 0 && (
                      <span className="flex items-center gap-1 text-sm text-gray-500">
                        <Image className="w-4 h-4" />
                        {stage.screenshots.length} screenshots
                      </span>
                    )}
                  </div>

                  <div className="p-4">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-gray-500">
                          <th className="pb-2 w-8">#</th>
                          <th className="pb-2">Action</th>
                          <th className="pb-2">Expected</th>
                          <th className="pb-2">Actual</th>
                          <th className="pb-2 w-16">Status</th>
                          <th className="pb-2 w-20">Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stage.stepResults.map((step) => (
                          <tr key={step.stepOrder} className={clsx(
                            'border-b last:border-0',
                            step.status === 'fail' && 'bg-red-50'
                          )}>
                            <td className="py-2">{step.stepOrder}</td>
                            <td className="py-2 font-mono text-xs">{step.action}</td>
                            <td className="py-2 max-w-[200px] truncate" title={step.expectedResult}>
                              {step.expectedResult}
                            </td>
                            <td className="py-2 max-w-[200px] truncate" title={step.actualResult}>
                              {step.actualResult}
                            </td>
                            <td className="py-2">
                              <StepStatusIcon status={step.status} />
                            </td>
                            <td className="py-2 text-gray-500">{step.duration}ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* AI Analysis */}
          {analysis && (
            <div className="card">
              <h2 className="text-lg font-semibold mb-4">AI Analysis</h2>
              <div className="space-y-4">
                <div>
                  <p className="text-sm text-gray-500">Assessment</p>
                  <p className="font-medium">{analysis.overallAssessment}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Root Cause</p>
                  <p>{analysis.rootCause}</p>
                </div>
                {analysis.suggestedFixes?.length > 0 && (
                  <div>
                    <p className="text-sm text-gray-500 mb-2">Suggested Fixes</p>
                    <ul className="list-disc pl-5 space-y-1">
                      {analysis.suggestedFixes.map((fix: string, idx: number) => (
                        <li key={idx}>{fix}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="text-sm text-gray-500">
                  Confidence: {Math.round((analysis.confidence || 0) * 100)}%
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StatusBadge({ status, small }: { status: string; small?: boolean }) {
  const config: Record<string, { color: string; text: string }> = {
    pass: { color: 'bg-green-100 text-green-700', text: 'Passed' },
    fail: { color: 'bg-red-100 text-red-700', text: 'Failed' },
    partial: { color: 'bg-yellow-100 text-yellow-700', text: 'Partial' },
  };

  const { color, text } = config[status] || config.partial;

  return (
    <span className={clsx(
      'rounded-full font-medium',
      color,
      small ? 'px-2 py-0.5 text-xs mt-1 inline-block' : 'px-3 py-1 text-sm'
    )}>
      {text}
    </span>
  );
}

function StepStatusIcon({ status }: { status: string }) {
  if (status === 'pass') return <CheckCircle className="w-5 h-5 text-green-500" />;
  if (status === 'fail') return <XCircle className="w-5 h-5 text-red-500" />;
  return <Clock className="w-5 h-5 text-yellow-500" />;
}

function StatCard({ label, value, color }: { label: string; value: number | string; color?: string }) {
  const textColor = color === 'green' ? 'text-green-600' : color === 'red' ? 'text-red-600' : 'text-gray-900';
  
  return (
    <div className="bg-gray-50 p-4 rounded-lg">
      <p className={clsx('text-2xl font-bold', textColor)}>{value}</p>
      <p className="text-sm text-gray-500">{label}</p>
    </div>
  );
}
