import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { scenariosApi, workflowsApi, ScenarioInput } from '../../services/api';
import { Loader2, Sparkles } from 'lucide-react';

export default function ScenarioBuilder() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<ScenarioInput>({
    title: '',
    description: '',
    workflowName: '',
    userRole: '',
    businessContext: '',
    preconditions: [],
  });
  const [preconditionInput, setPreconditionInput] = useState('');

  const { data: workflows, isLoading: workflowsLoading } = useQuery({
    queryKey: ['workflows'],
    queryFn: workflowsApi.list,
  });

  const generateMutation = useMutation({
    mutationFn: scenariosApi.generate,
    onSuccess: (scenario) => {
      navigate(`/scenarios/${scenario.id}`);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    generateMutation.mutate(formData);
  };

  const addPrecondition = () => {
    if (preconditionInput.trim()) {
      setFormData({
        ...formData,
        preconditions: [...(formData.preconditions || []), preconditionInput.trim()],
      });
      setPreconditionInput('');
    }
  };

  const removePrecondition = (index: number) => {
    setFormData({
      ...formData,
      preconditions: formData.preconditions?.filter((_, i) => i !== index),
    });
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Create New Test Scenario</h1>

      <form onSubmit={handleSubmit} className="card space-y-6">
        <div>
          <label className="label">Scenario Title *</label>
          <input
            type="text"
            className="input"
            placeholder="e.g., Order Entry Happy Path"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            required
          />
        </div>

        <div>
          <label className="label">Description *</label>
          <textarea
            className="input min-h-[100px]"
            placeholder="Describe what this test scenario should verify..."
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            required
          />
        </div>

        <div>
          <label className="label">Workflow *</label>
          {workflowsLoading ? (
            <p className="text-gray-500">Loading workflows...</p>
          ) : (
            <select
              className="input"
              value={formData.workflowName}
              onChange={(e) => setFormData({ ...formData, workflowName: e.target.value })}
              required
            >
              <option value="">Select a workflow...</option>
              {workflows?.map((w) => (
                <option key={w.name} value={w.name}>
                  {w.name} - {w.description}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <label className="label">User Role</label>
          <input
            type="text"
            className="input"
            placeholder="e.g., Trader, Portfolio Manager"
            value={formData.userRole}
            onChange={(e) => setFormData({ ...formData, userRole: e.target.value })}
          />
        </div>

        <div>
          <label className="label">Business Context</label>
          <textarea
            className="input min-h-[80px]"
            placeholder="Describe the business context or use case..."
            value={formData.businessContext}
            onChange={(e) => setFormData({ ...formData, businessContext: e.target.value })}
          />
        </div>

        <div>
          <label className="label">Preconditions</label>
          <div className="flex gap-2 mb-2">
            <input
              type="text"
              className="input flex-1"
              placeholder="Add a precondition..."
              value={preconditionInput}
              onChange={(e) => setPreconditionInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addPrecondition())}
            />
            <button type="button" onClick={addPrecondition} className="btn btn-secondary">
              Add
            </button>
          </div>
          {formData.preconditions && formData.preconditions.length > 0 && (
            <ul className="space-y-1">
              {formData.preconditions.map((p, i) => (
                <li key={i} className="flex items-center justify-between bg-gray-50 px-3 py-2 rounded">
                  <span className="text-sm">{p}</span>
                  <button
                    type="button"
                    onClick={() => removePrecondition(i)}
                    className="text-red-500 text-sm hover:underline"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="pt-4 border-t">
          <button
            type="submit"
            disabled={generateMutation.isPending || !formData.title || !formData.workflowName}
            className="btn btn-primary w-full flex items-center justify-center gap-2"
          >
            {generateMutation.isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating with AI...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Generate Test Scenario
              </>
            )}
          </button>
          {generateMutation.isError && (
            <p className="mt-2 text-sm text-red-600">
              Error: {(generateMutation.error as Error).message}
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
