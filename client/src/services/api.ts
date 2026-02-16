import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Types
export interface ScenarioInput {
  title: string;
  description: string;
  workflowName: string;
  userRole?: string;
  preconditions?: string[];
  businessContext?: string;
}

export interface TestScenario {
  id: string;
  title: string;
  description: string;
  workflowName: string;
  stages: WorkflowStage[];
  acceptanceCriteria: AcceptanceCriteria[];
  testSteps: TestStep[];
  dataRequirements: DataRequirement[];
  status: 'draft' | 'reviewed' | 'approved' | 'running' | 'completed' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowStage {
  name: string;
  order: number;
  description: string;
  entryConditions?: string[];
  exitConditions?: string[];
  steps: TestStep[];
}

export interface TestStep {
  order: number;
  action: string;
  target: string;
  value?: string;
  expectedResult: string;
  isGlue42Action?: boolean;
  glue42Method?: string;
}

export interface AcceptanceCriteria {
  id: string;
  given: string;
  when: string;
  then: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
}

export interface DataRequirement {
  field: string;
  type: 'referential' | 'mock';
  description: string;
  defaultValue?: string;
  editable: boolean;
}

export interface DryRunResult {
  scenarioId: string;
  scenarioTitle: string;
  startedAt: string;
  completedAt: string;
  overallStatus: 'pass' | 'fail' | 'partial';
  stageResults: StageResult[];
  summary: RunSummary;
}

export interface StageResult {
  stageName: string;
  status: 'pass' | 'fail' | 'skipped';
  stepResults: StepResult[];
  duration: number;
  screenshots: string[];
}

export interface StepResult {
  stepOrder: number;
  action: string;
  expectedResult: string;
  actualResult: string;
  status: 'pass' | 'fail' | 'warning';
  screenshot?: string;
  error?: string;
  duration: number;
}

export interface RunSummary {
  totalStages: number;
  passedStages: number;
  failedStages: number;
  totalSteps: number;
  passedSteps: number;
  failedSteps: number;
  duration: number;
}

export interface WorkflowDefinition {
  name: string;
  description: string;
  stages: {
    name: string;
    description: string;
    uiElements: UIElement[];
    glue42Interactions?: Glue42Interaction[];
  }[];
}

export interface UIElement {
  name: string;
  selector: string;
  type: string;
  required?: boolean;
  dataField?: string;
}

export interface Glue42Interaction {
  type: string;
  name: string;
  description: string;
}

// API Functions
export const scenariosApi = {
  list: () => api.get<{ data: TestScenario[] }>('/scenarios').then(r => r.data.data),
  get: (id: string) => api.get<{ data: TestScenario }>(`/scenarios/${id}`).then(r => r.data.data),
  create: (data: Partial<TestScenario>) => api.post<{ data: TestScenario }>('/scenarios', data).then(r => r.data.data),
  generate: (input: ScenarioInput) => api.post<{ data: TestScenario }>('/scenarios/generate', input).then(r => r.data.data),
  update: (id: string, data: Partial<TestScenario>) => api.put<{ data: TestScenario }>(`/scenarios/${id}`, data).then(r => r.data.data),
  delete: (id: string) => api.delete(`/scenarios/${id}`),
  updateStatus: (id: string, status: TestScenario['status']) => api.patch(`/scenarios/${id}/status`, { status }),
  enhance: (id: string) => api.post<{ data: TestScenario }>(`/scenarios/${id}/enhance`).then(r => r.data.data),
  dryRun: (id: string, options?: { headless?: boolean; mockGlue?: boolean; dataOverrides?: Record<string, string> }) => 
    api.post<{ data: DryRunResult }>(`/scenarios/${id}/dry-run`, options).then(r => r.data.data),
  getResults: (id: string) => api.get<{ data: DryRunResult[] }>(`/scenarios/${id}/results`).then(r => r.data.data),
  analyze: (id: string) => api.post<{ data: any }>(`/scenarios/${id}/analyze`).then(r => r.data.data),
};

export const workflowsApi = {
  list: () => api.get<{ data: { name: string; description: string; stageCount: number }[] }>('/workflows').then(r => r.data.data),
  get: (name: string) => api.get<{ data: WorkflowDefinition }>(`/workflows/${name}`).then(r => r.data.data),
};

export const dataApi = {
  getReferential: () => api.get<{ data: any[] }>('/data/referential').then(r => r.data.data),
  generateMock: (requirements: DataRequirement[]) => 
    api.post<{ data: Record<string, string> }>('/data/mock', { requirements }).then(r => r.data.data),
};

export const cucumberApi = {
  generate: (id: string) => api.post<{ data: { featurePath: string; stepsPath: string } }>(`/cucumber/generate/${id}`).then(r => r.data.data),
  run: (id: string) => api.post<{ data: any }>(`/cucumber/run/${id}`).then(r => r.data.data),
  getFeature: (id: string) => api.get<{ data: { content: string } }>(`/cucumber/feature/${id}`).then(r => r.data.data),
  getSteps: (id: string) => api.get<{ data: { content: string } }>(`/cucumber/steps/${id}`).then(r => r.data.data),
};

export default api;
