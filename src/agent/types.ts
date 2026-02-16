export interface ScenarioInput {
  title: string;
  description: string;
  workflowName: string;
  userRole?: string;
  preconditions?: string[];
  businessContext?: string;
}

export interface TestStep {
  order: number;
  action: string;
  target: string; // CSS selector or Glue42 action
  value?: string;
  expectedResult: string;
  screenshotLabel?: string;
  isGlue42Action?: boolean;
  glue42Method?: string;
  glue42Args?: Record<string, unknown>;
  waitCondition?: WaitCondition;
}

export interface WaitCondition {
  type: 'selector' | 'navigation' | 'network' | 'glue42Event' | 'timeout';
  value: string;
  timeout?: number;
}

export interface AcceptanceCriteria {
  id: string;
  given: string;
  when: string;
  then: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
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

export interface DataRequirement {
  field: string;
  type: 'referential' | 'mock';
  description: string;
  defaultValue?: string;
  editable: boolean;
  validationRule?: string;
  options?: string[]; // For select-type fields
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
  dataUsed: Record<string, string>;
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
  type: 'input' | 'button' | 'select' | 'checkbox' | 'radio' | 'text' | 'table' | 'modal';
  required?: boolean;
  dataField?: string;
}

export interface Glue42Interaction {
  type: 'method' | 'stream' | 'context' | 'interop' | 'channel';
  name: string;
  description: string;
  args?: Record<string, unknown>;
}
