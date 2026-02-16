import { v4 as uuidv4 } from 'uuid';
import { logger } from '../config/logger';
import { callOllamaWithRetry } from './ollama-client';
import {
  ScenarioInput,
  TestScenario,
  TestStep,
  WorkflowStage,
  DataRequirement,
  AcceptanceCriteria,
  WorkflowDefinition,
  WaitCondition,
} from './types';

/**
 * Builds the system prompt that teaches the AI about Glue42 concepts and the expected output format.
 */
function buildSystemPrompt(): string {
  return `You are an expert QA engineer specializing in Playwright UI test automation for enterprise desktop applications that use Glue42 (tick42glue) for inter-application communication.

## Glue42 Concepts You Must Understand

1. **Interop Methods**: Glue42 allows applications to register and invoke methods across application boundaries. For testing, you simulate calling interop methods (e.g., "T42.CRM.GetClientDetails") and verifying responses.

2. **Shared Contexts**: Named data objects shared between applications. When one app updates a shared context (e.g., "SelectedClient"), all subscribed apps receive the update. Tests must verify context propagation.

3. **Channels**: Color-coded data channels that applications can join. Data published on a channel is received by all apps on the same channel. Tests verify channel join/leave and data flow.

4. **App Management**: Glue42 can launch, focus, close, and manage application instances. Tests may need to verify that triggering an action in one app causes another app to launch or update.

5. **Streams**: Real-time data streaming between apps. A publisher pushes data; subscribers receive it. Tests verify stream subscription and data receipt.

## Output Format

You must return a valid JSON object matching the TestScenario structure. All fields must be populated. Generate realistic CSS selectors based on the UI elements described. For Glue42 actions, set isGlue42Action to true and provide glue42Method and glue42Args.

Every test step must have a waitCondition so the executor knows when to proceed. Use appropriate wait types:
- "selector" for waiting until a UI element appears
- "navigation" for page navigations
- "network" for API/network calls to complete
- "glue42Event" for Glue42 interop responses, context updates, or channel data
- "timeout" for fixed waits when no better signal is available

Generate data requirements for any dynamic data the test needs (e.g., client IDs, account numbers, dates). Mark referential data that should come from real data sources and mock data that can be generated.`;
}

/**
 * Builds the user prompt containing the scenario input and optional workflow definition.
 */
function buildUserPrompt(
  input: ScenarioInput,
  workflowDefinition?: WorkflowDefinition,
): string {
  let prompt = `Generate a comprehensive test scenario for the following:

**Title**: ${input.title}
**Description**: ${input.description}
**Workflow**: ${input.workflowName}`;

  if (input.userRole) {
    prompt += `\n**User Role**: ${input.userRole}`;
  }

  if (input.preconditions && input.preconditions.length > 0) {
    prompt += `\n**Preconditions**:\n${input.preconditions.map((p) => `  - ${p}`).join('\n')}`;
  }

  if (input.businessContext) {
    prompt += `\n**Business Context**: ${input.businessContext}`;
  }

  if (workflowDefinition) {
    prompt += `\n\n## Workflow Definition\n`;
    prompt += `**Name**: ${workflowDefinition.name}\n`;
    prompt += `**Description**: ${workflowDefinition.description}\n\n`;
    prompt += `### Stages:\n`;

    for (const stage of workflowDefinition.stages) {
      prompt += `\n#### Stage: ${stage.name}\n`;
      prompt += `Description: ${stage.description}\n`;
      prompt += `UI Elements:\n`;

      for (const el of stage.uiElements) {
        prompt += `  - ${el.name} (${el.type}, selector: "${el.selector}"${el.required ? ', required' : ''}${el.dataField ? `, dataField: "${el.dataField}"` : ''})\n`;
      }

      if (stage.glue42Interactions && stage.glue42Interactions.length > 0) {
        prompt += `Glue42 Interactions:\n`;
        for (const interaction of stage.glue42Interactions) {
          prompt += `  - [${interaction.type}] ${interaction.name}: ${interaction.description}`;
          if (interaction.args) {
            prompt += ` (args: ${JSON.stringify(interaction.args)})`;
          }
          prompt += '\n';
        }
      }
    }
  }

  prompt += `\n\nReturn the complete TestScenario as a JSON object. Include:
1. Multiple workflow stages with proper ordering, entry/exit conditions, and test steps per stage
2. Acceptance criteria in Given/When/Then format with priorities
3. A flat list of all testSteps with sequential ordering across stages
4. Data requirements for all dynamic fields
5. Glue42-specific steps where the workflow involves inter-app communication

The JSON must be parseable. Do not include markdown code fences or any text outside the JSON.`;

  return prompt;
}

/**
 * Parses the raw AI response into a structured TestScenario.
 * Handles potential JSON extraction from markdown-wrapped responses.
 */
function parseScenarioResponse(raw: string, input: ScenarioInput): TestScenario {
  let jsonStr = raw.trim();

  // Strip markdown code fences if the model included them despite instructions
  const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    jsonStr = fenceMatch[1].trim();
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (parseError) {
    logger.error('Failed to parse AI response as JSON', { raw: jsonStr.substring(0, 500) });
    throw new Error(`Failed to parse scenario JSON from AI response: ${(parseError as Error).message}`);
  }

  const now = new Date().toISOString();
  const scenarioId = (parsed.id as string) || uuidv4();

  // Normalize stages
  const stages: WorkflowStage[] = Array.isArray(parsed.stages)
    ? (parsed.stages as Record<string, unknown>[]).map((s, idx) => normalizeStage(s, idx))
    : [];

  // Normalize acceptance criteria
  const acceptanceCriteria: AcceptanceCriteria[] = Array.isArray(parsed.acceptanceCriteria)
    ? (parsed.acceptanceCriteria as Record<string, unknown>[]).map((ac, idx) => normalizeAcceptanceCriteria(ac, idx))
    : [];

  // Normalize flat testSteps
  const testSteps: TestStep[] = Array.isArray(parsed.testSteps)
    ? (parsed.testSteps as Record<string, unknown>[]).map((ts, idx) => normalizeTestStep(ts, idx))
    : flattenStagesIntoSteps(stages);

  // Normalize data requirements
  const dataRequirements: DataRequirement[] = Array.isArray(parsed.dataRequirements)
    ? (parsed.dataRequirements as Record<string, unknown>[]).map(normalizeDataRequirement)
    : [];

  return {
    id: scenarioId,
    title: (parsed.title as string) || input.title,
    description: (parsed.description as string) || input.description,
    workflowName: (parsed.workflowName as string) || input.workflowName,
    stages,
    acceptanceCriteria,
    testSteps,
    dataRequirements,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Normalizes a raw stage object from the AI response.
 */
function normalizeStage(raw: Record<string, unknown>, index: number): WorkflowStage {
  const steps: TestStep[] = Array.isArray(raw.steps)
    ? (raw.steps as Record<string, unknown>[]).map((s, idx) => normalizeTestStep(s, idx))
    : [];

  return {
    name: (raw.name as string) || `Stage ${index + 1}`,
    order: typeof raw.order === 'number' ? raw.order : index + 1,
    description: (raw.description as string) || '',
    entryConditions: Array.isArray(raw.entryConditions) ? (raw.entryConditions as string[]) : undefined,
    exitConditions: Array.isArray(raw.exitConditions) ? (raw.exitConditions as string[]) : undefined,
    steps,
  };
}

/**
 * Normalizes a raw test step object from the AI response.
 */
function normalizeTestStep(raw: Record<string, unknown>, index: number): TestStep {
  const step: TestStep = {
    order: typeof raw.order === 'number' ? raw.order : index + 1,
    action: (raw.action as string) || 'unknown',
    target: (raw.target as string) || '',
    expectedResult: (raw.expectedResult as string) || '',
  };

  if (raw.value !== undefined && raw.value !== null) {
    step.value = String(raw.value);
  }

  if (raw.screenshotLabel) {
    step.screenshotLabel = raw.screenshotLabel as string;
  }

  if (raw.isGlue42Action === true) {
    step.isGlue42Action = true;
    step.glue42Method = (raw.glue42Method as string) || undefined;
    step.glue42Args = (raw.glue42Args as Record<string, unknown>) || undefined;
  }

  if (raw.waitCondition && typeof raw.waitCondition === 'object') {
    const wc = raw.waitCondition as Record<string, unknown>;
    step.waitCondition = normalizeWaitCondition(wc);
  }

  return step;
}

/**
 * Normalizes a wait condition from the AI response.
 */
function normalizeWaitCondition(raw: Record<string, unknown>): WaitCondition {
  const validTypes = ['selector', 'navigation', 'network', 'glue42Event', 'timeout'] as const;
  const rawType = raw.type as string;
  const type = validTypes.includes(rawType as typeof validTypes[number])
    ? (rawType as WaitCondition['type'])
    : 'timeout';

  return {
    type,
    value: (raw.value as string) || '1000',
    timeout: typeof raw.timeout === 'number' ? raw.timeout : 30000,
  };
}

/**
 * Normalizes an acceptance criteria object from the AI response.
 */
function normalizeAcceptanceCriteria(raw: Record<string, unknown>, index: number): AcceptanceCriteria {
  const validPriorities = ['critical', 'high', 'medium', 'low'] as const;
  const rawPriority = raw.priority as string;
  const priority = validPriorities.includes(rawPriority as typeof validPriorities[number])
    ? (rawPriority as AcceptanceCriteria['priority'])
    : 'medium';

  return {
    id: (raw.id as string) || `AC-${index + 1}`,
    given: (raw.given as string) || '',
    when: (raw.when as string) || '',
    then: (raw.then as string) || '',
    priority,
  };
}

/**
 * Normalizes a data requirement object from the AI response.
 */
function normalizeDataRequirement(raw: Record<string, unknown>): DataRequirement {
  return {
    field: (raw.field as string) || 'unknown',
    type: raw.type === 'referential' ? 'referential' : 'mock',
    description: (raw.description as string) || '',
    defaultValue: raw.defaultValue as string | undefined,
    editable: raw.editable === true,
    validationRule: raw.validationRule as string | undefined,
    options: Array.isArray(raw.options) ? (raw.options as string[]) : undefined,
  };
}

/**
 * Flattens all steps from all stages into a single ordered array.
 * Used when the AI does not provide a separate flat testSteps array.
 */
function flattenStagesIntoSteps(stages: WorkflowStage[]): TestStep[] {
  const allSteps: TestStep[] = [];
  let globalOrder = 1;

  for (const stage of stages) {
    for (const step of stage.steps) {
      allSteps.push({ ...step, order: globalOrder });
      globalOrder++;
    }
  }

  return allSteps;
}

/**
 * Generates a complete TestScenario from a ScenarioInput using the OpenAI API.
 *
 * @param input - The scenario input provided by the tester.
 * @param workflowDefinition - Optional workflow definition to provide stage/UI element context.
 * @returns A fully populated TestScenario ready for review or execution.
 */
export async function generateScenario(
  input: ScenarioInput,
  workflowDefinition?: WorkflowDefinition,
): Promise<TestScenario> {
  logger.info(`Generating scenario for workflow: ${input.workflowName}`, {
    title: input.title,
    hasWorkflowDef: !!workflowDefinition,
  });

  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(input, workflowDefinition);

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  const rawResponse = await callOllamaWithRetry(messages);
  logger.info('Received scenario response from Ollama, parsing...');

  const scenario = parseScenarioResponse(rawResponse, input);

  logger.info(`Scenario generated successfully: ${scenario.id}`, {
    stages: scenario.stages.length,
    steps: scenario.testSteps.length,
    acceptanceCriteria: scenario.acceptanceCriteria.length,
    dataRequirements: scenario.dataRequirements.length,
  });

  return scenario;
}

/**
 * Generates an enhanced scenario by running a second AI pass that refines
 * the initial scenario with additional edge-case steps and improved selectors.
 *
 * @param scenario - The initial TestScenario to enhance.
 * @param workflowDefinition - Optional workflow definition for additional context.
 * @returns An enhanced TestScenario with refined steps and additional coverage.
 */
export async function enhanceScenario(
  scenario: TestScenario,
  workflowDefinition?: WorkflowDefinition,
): Promise<TestScenario> {
  logger.info(`Enhancing scenario: ${scenario.id}`);

  const systemPrompt = `You are an expert QA engineer reviewing and enhancing a Playwright UI test scenario for an application using Glue42 (tick42glue).

Your task is to review the provided test scenario and enhance it by:
1. Adding missing edge-case test steps (validation errors, network failures, Glue42 disconnections)
2. Improving CSS selectors to be more resilient (prefer data-testid, aria-label, role-based selectors)
3. Adding more specific wait conditions to reduce flakiness
4. Ensuring Glue42 interactions have proper error handling steps
5. Adding screenshot labels at critical verification points
6. Verifying stage transition conditions are properly tested

Return the enhanced TestScenario as a valid JSON object. Do not include markdown code fences.`;

  const userPrompt = `Here is the test scenario to enhance:

${JSON.stringify(scenario, null, 2)}

${workflowDefinition ? `\nWorkflow Definition:\n${JSON.stringify(workflowDefinition, null, 2)}` : ''}

Return the enhanced JSON. Preserve the existing id, createdAt, and workflowName. Update the updatedAt timestamp.`;

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  const rawResponse = await callOllamaWithRetry(messages, 0.3);
  const enhanced = parseScenarioResponse(rawResponse, {
    title: scenario.title,
    description: scenario.description,
    workflowName: scenario.workflowName,
  });

  // Preserve original metadata
  enhanced.id = scenario.id;
  enhanced.createdAt = scenario.createdAt;
  enhanced.updatedAt = new Date().toISOString();

  logger.info(`Scenario enhanced: ${enhanced.id}`, {
    originalSteps: scenario.testSteps.length,
    enhancedSteps: enhanced.testSteps.length,
    originalCriteria: scenario.acceptanceCriteria.length,
    enhancedCriteria: enhanced.acceptanceCriteria.length,
  });

  return enhanced;
}

/**
 * Generates test steps for a single workflow stage.
 * Useful for incremental scenario building where the tester adds one stage at a time.
 *
 * @param stageName - Name of the workflow stage.
 * @param stageDescription - Description of what happens in this stage.
 * @param uiElements - UI elements available in this stage.
 * @param glue42Interactions - Optional Glue42 interactions available in this stage.
 * @param previousStageContext - Optional summary of what happened in previous stages.
 * @returns An array of TestStep objects for this stage.
 */
export async function generateStageSteps(
  stageName: string,
  stageDescription: string,
  uiElements: { name: string; selector: string; type: string; required?: boolean }[],
  glue42Interactions?: { type: string; name: string; description: string; args?: Record<string, unknown> }[],
  previousStageContext?: string,
): Promise<TestStep[]> {
  logger.info(`Generating steps for stage: ${stageName}`);

  const systemPrompt = `You are an expert QA engineer generating Playwright test steps for a single workflow stage in a Glue42-integrated application.

Return a JSON array of TestStep objects. Each step must have: order, action, target, expectedResult, and a waitCondition. For Glue42 actions, include isGlue42Action, glue42Method, and glue42Args.

Do not include markdown code fences. Return only the JSON array.`;

  let userPrompt = `Generate test steps for the following stage:

**Stage Name**: ${stageName}
**Description**: ${stageDescription}

**UI Elements**:
${uiElements.map((el) => `  - ${el.name} (${el.type}, selector: "${el.selector}"${el.required ? ', required' : ''})`).join('\n')}`;

  if (glue42Interactions && glue42Interactions.length > 0) {
    userPrompt += `\n\n**Glue42 Interactions**:
${glue42Interactions.map((i) => `  - [${i.type}] ${i.name}: ${i.description}${i.args ? ` (args: ${JSON.stringify(i.args)})` : ''}`).join('\n')}`;
  }

  if (previousStageContext) {
    userPrompt += `\n\n**Previous Stage Context**: ${previousStageContext}`;
  }

  userPrompt += '\n\nReturn only the JSON array of TestStep objects.';

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  const rawResponse = await callOllamaWithRetry(messages);

  let jsonStr = rawResponse.trim();
  const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    jsonStr = fenceMatch[1].trim();
  }

  let parsedSteps: Record<string, unknown>[];
  try {
    parsedSteps = JSON.parse(jsonStr);
  } catch (parseError) {
    logger.error('Failed to parse stage steps JSON', { raw: jsonStr.substring(0, 500) });
    throw new Error(`Failed to parse stage steps JSON: ${(parseError as Error).message}`);
  }

  if (!Array.isArray(parsedSteps)) {
    throw new Error('AI response for stage steps is not an array');
  }

  const steps = parsedSteps.map((s, idx) => normalizeTestStep(s, idx));

  logger.info(`Generated ${steps.length} steps for stage: ${stageName}`);
  return steps;
}
