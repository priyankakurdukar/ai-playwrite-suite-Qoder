import { v4 as uuidv4 } from 'uuid';
import { logger } from '../config/logger';
import { callOllamaWithRetry } from './ollama-client';
import {
  AcceptanceCriteria,
  TestScenario,
  WorkflowDefinition,
} from './types';

/**
 * Builds the system prompt for acceptance criteria generation.
 */
function buildSystemPrompt(): string {
  return `You are a senior QA analyst generating acceptance criteria for UI test scenarios in enterprise desktop applications that use Glue42 (tick42glue) for inter-application communication.

## Your Expertise

You understand:
- **Glue42 Interop Methods**: Cross-application method invocation. Tests must verify methods are callable, return correct data, and handle timeouts.
- **Shared Contexts**: Named objects shared between apps. Criteria should verify context updates propagate correctly and subscribers receive data.
- **Channels**: Color-coded data channels. Criteria should cover joining channels, publishing data, and receiving data across apps.
- **App Management**: Launching, focusing, and closing apps. Criteria should verify application lifecycle events.
- **Streams**: Real-time data streaming. Criteria should verify subscription, data receipt, and unsubscription.

## Output Requirements

Generate acceptance criteria in Gherkin-style Given/When/Then format. Each criterion must have:
- **id**: A unique identifier (e.g., "AC-001")
- **given**: The precondition or initial state
- **when**: The action or trigger
- **then**: The expected outcome
- **priority**: One of "critical", "high", "medium", "low"

### Priority Guidelines
- **critical**: Core business workflow must work; authentication; data integrity; Glue42 interop for primary workflows
- **high**: Important validations; error handling for common errors; stage transitions; key UI interactions
- **medium**: Edge cases; optional field validations; secondary Glue42 interactions; UI polish
- **low**: Cosmetic issues; nice-to-have behaviors; uncommon edge cases

### Coverage Categories
Generate criteria covering:
1. **Happy path**: The primary workflow succeeds end-to-end
2. **Input validation**: Required fields, format validation, boundary values
3. **Error handling**: Network failures, invalid data, timeouts
4. **Glue42 integration**: Interop methods, context sharing, channel data, app lifecycle
5. **Stage transitions**: Moving between workflow stages, entry/exit conditions
6. **Data integrity**: Data persists correctly, calculations are accurate
7. **Concurrency**: Multiple users, race conditions (if applicable)

Return a JSON array of AcceptanceCriteria objects. Do not include markdown code fences or any text outside the JSON array.`;
}

/**
 * Builds the user prompt with scenario and workflow details.
 */
function buildUserPrompt(
  scenario: TestScenario,
  workflowDefinition?: WorkflowDefinition,
): string {
  let prompt = `Generate comprehensive acceptance criteria for the following test scenario:

**Title**: ${scenario.title}
**Description**: ${scenario.description}
**Workflow**: ${scenario.workflowName}

### Stages:
${scenario.stages.map((stage) => `- **${stage.name}** (order: ${stage.order}): ${stage.description}
  Entry conditions: ${stage.entryConditions?.join(', ') || 'none'}
  Exit conditions: ${stage.exitConditions?.join(', ') || 'none'}
  Steps: ${stage.steps.length} test steps`).join('\n')}

### Existing Test Steps:
${scenario.testSteps.map((step) => `  ${step.order}. [${step.action}] target: "${step.target}" ${step.isGlue42Action ? `(Glue42: ${step.glue42Method})` : ''} -> Expected: ${step.expectedResult}`).join('\n')}

### Data Requirements:
${scenario.dataRequirements.map((dr) => `  - ${dr.field} (${dr.type}): ${dr.description}`).join('\n')}`;

  if (workflowDefinition) {
    prompt += `\n\n### Workflow Definition:
**Name**: ${workflowDefinition.name}
**Description**: ${workflowDefinition.description}

Stages with UI details:
${workflowDefinition.stages.map((stage) => {
  let stageStr = `- **${stage.name}**: ${stage.description}\n`;
  stageStr += `  UI Elements: ${stage.uiElements.map((el) => `${el.name}(${el.type}${el.required ? ',required' : ''})`).join(', ')}\n`;
  if (stage.glue42Interactions && stage.glue42Interactions.length > 0) {
    stageStr += `  Glue42: ${stage.glue42Interactions.map((g) => `[${g.type}]${g.name}`).join(', ')}`;
  }
  return stageStr;
}).join('\n')}`;
  }

  prompt += `\n\nGenerate at least 10 acceptance criteria covering all categories (happy path, validation, errors, Glue42, stage transitions, data integrity). Return only the JSON array.`;

  return prompt;
}

/**
 * Parses and normalizes the raw AI response into AcceptanceCriteria objects.
 */
function parseAcceptanceCriteriaResponse(raw: string): AcceptanceCriteria[] {
  let jsonStr = raw.trim();

  // Strip markdown code fences if present
  const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    jsonStr = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (parseError) {
    logger.error('Failed to parse acceptance criteria JSON', { raw: jsonStr.substring(0, 500) });
    throw new Error(`Failed to parse acceptance criteria JSON: ${(parseError as Error).message}`);
  }

  if (!Array.isArray(parsed)) {
    // If the model returned an object with a key containing the array, try to extract it
    if (typeof parsed === 'object' && parsed !== null) {
      const obj = parsed as Record<string, unknown>;
      const arrayKey = Object.keys(obj).find((key) => Array.isArray(obj[key]));
      if (arrayKey) {
        parsed = obj[arrayKey];
      } else {
        throw new Error('AI response is not an array and does not contain an array property');
      }
    } else {
      throw new Error('AI response is not an array of acceptance criteria');
    }
  }

  const validPriorities = ['critical', 'high', 'medium', 'low'] as const;

  return (parsed as Record<string, unknown>[]).map((item, index) => {
    const rawPriority = item.priority as string;
    const priority = validPriorities.includes(rawPriority as typeof validPriorities[number])
      ? (rawPriority as AcceptanceCriteria['priority'])
      : 'medium';

    return {
      id: (item.id as string) || `AC-${String(index + 1).padStart(3, '0')}`,
      given: (item.given as string) || '',
      when: (item.when as string) || '',
      then: (item.then as string) || '',
      priority,
    };
  });
}

/**
 * Generates acceptance criteria for a test scenario using OpenAI.
 *
 * @param scenario - The test scenario to generate criteria for.
 * @param workflowDefinition - Optional workflow definition for additional context.
 * @returns An array of AcceptanceCriteria objects.
 */
export async function generateAcceptanceCriteria(
  scenario: TestScenario,
  workflowDefinition?: WorkflowDefinition,
): Promise<AcceptanceCriteria[]> {
  logger.info(`Generating acceptance criteria for scenario: ${scenario.id}`, {
    title: scenario.title,
    stages: scenario.stages.length,
  });

  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(scenario, workflowDefinition);

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  const rawResponse = await callOllamaWithRetry(messages);
  logger.info('Received acceptance criteria response from Ollama, parsing...');

  const criteria = parseAcceptanceCriteriaResponse(rawResponse);

  logger.info(`Generated ${criteria.length} acceptance criteria for scenario: ${scenario.id}`, {
    critical: criteria.filter((c) => c.priority === 'critical').length,
    high: criteria.filter((c) => c.priority === 'high').length,
    medium: criteria.filter((c) => c.priority === 'medium').length,
    low: criteria.filter((c) => c.priority === 'low').length,
  });

  return criteria;
}

/**
 * Generates additional acceptance criteria specifically focused on Glue42 integration scenarios.
 *
 * @param scenario - The test scenario.
 * @param workflowDefinition - The workflow definition containing Glue42 interaction details.
 * @returns Additional AcceptanceCriteria focused on Glue42 edge cases.
 */
export async function generateGlue42Criteria(
  scenario: TestScenario,
  workflowDefinition: WorkflowDefinition,
): Promise<AcceptanceCriteria[]> {
  logger.info(`Generating Glue42-specific acceptance criteria for scenario: ${scenario.id}`);

  // Collect all Glue42 interactions from the workflow definition
  const allGlue42Interactions = workflowDefinition.stages.flatMap(
    (stage) => (stage.glue42Interactions || []).map((interaction) => ({
      stageName: stage.name,
      ...interaction,
    })),
  );

  if (allGlue42Interactions.length === 0) {
    logger.info('No Glue42 interactions found in workflow definition, skipping Glue42 criteria generation');
    return [];
  }

  const systemPrompt = `You are a Glue42 integration testing specialist. Generate acceptance criteria focused exclusively on Glue42 (tick42glue) integration testing scenarios.

For each Glue42 interaction, generate criteria covering:
1. **Successful invocation**: The interop method/context/channel/stream works correctly
2. **Timeout handling**: What happens when Glue42 operations time out
3. **Disconnection recovery**: Behavior when the Glue42 gateway is temporarily unavailable
4. **Data validation**: Verifying the data sent/received through Glue42 is correct
5. **Cross-app verification**: Confirming the target application received and processed the data
6. **Error responses**: Handling error responses from interop methods
7. **Channel switching**: If channels are used, test switching between channels
8. **Context conflicts**: If shared contexts are used, test concurrent updates

Return a JSON array of AcceptanceCriteria objects with id, given, when, then, and priority fields. Do not include markdown code fences.`;

  const userPrompt = `Scenario: ${scenario.title}
Workflow: ${scenario.workflowName}

Glue42 Interactions in this workflow:
${allGlue42Interactions.map((i) => `- [${i.type}] ${i.name} (in stage "${i.stageName}"): ${i.description}${i.args ? ` | args: ${JSON.stringify(i.args)}` : ''}`).join('\n')}

Generate acceptance criteria for all Glue42 edge cases and integration scenarios. Return only the JSON array.`;

  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  const rawResponse = await callOllamaWithRetry(messages);
  const criteria = parseAcceptanceCriteriaResponse(rawResponse);

  // Ensure IDs don't conflict with existing criteria by prefixing with G42
  const reIdCriteria = criteria.map((c, index) => ({
    ...c,
    id: `G42-${String(index + 1).padStart(3, '0')}`,
  }));

  logger.info(`Generated ${reIdCriteria.length} Glue42-specific acceptance criteria`);
  return reIdCriteria;
}

/**
 * Merges multiple sets of acceptance criteria, deduplicating by id.
 *
 * @param criteriaSets - One or more arrays of AcceptanceCriteria to merge.
 * @returns A single deduplicated array of AcceptanceCriteria, sorted by priority then id.
 */
export function mergeAcceptanceCriteria(
  ...criteriaSets: AcceptanceCriteria[][]
): AcceptanceCriteria[] {
  const idMap = new Map<string, AcceptanceCriteria>();

  for (const set of criteriaSets) {
    for (const criterion of set) {
      // If there's a conflict, keep the one with higher priority
      const existing = idMap.get(criterion.id);
      if (!existing || priorityRank(criterion.priority) < priorityRank(existing.priority)) {
        idMap.set(criterion.id, criterion);
      }
    }
  }

  const merged = Array.from(idMap.values());

  // Sort by priority (critical first), then by id
  merged.sort((a, b) => {
    const priorityDiff = priorityRank(a.priority) - priorityRank(b.priority);
    if (priorityDiff !== 0) return priorityDiff;
    return a.id.localeCompare(b.id);
  });

  return merged;
}

/**
 * Returns a numeric rank for a priority level (lower = higher priority).
 */
function priorityRank(priority: AcceptanceCriteria['priority']): number {
  const ranks: Record<AcceptanceCriteria['priority'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  return ranks[priority];
}

/**
 * Formats acceptance criteria into a human-readable Gherkin report.
 *
 * @param criteria - The acceptance criteria to format.
 * @returns A formatted string with Gherkin-style scenarios.
 */
export function formatCriteriaAsGherkin(criteria: AcceptanceCriteria[]): string {
  const lines: string[] = [];
  lines.push('# Acceptance Criteria Report');
  lines.push('');

  const grouped: Record<string, AcceptanceCriteria[]> = {
    critical: [],
    high: [],
    medium: [],
    low: [],
  };

  for (const c of criteria) {
    grouped[c.priority].push(c);
  }

  for (const priority of ['critical', 'high', 'medium', 'low'] as const) {
    const items = grouped[priority];
    if (items.length === 0) continue;

    lines.push(`## Priority: ${priority.toUpperCase()} (${items.length})`);
    lines.push('');

    for (const item of items) {
      lines.push(`### ${item.id}`);
      lines.push(`  Given ${item.given}`);
      lines.push(`  When ${item.when}`);
      lines.push(`  Then ${item.then}`);
      lines.push('');
    }
  }

  lines.push(`---`);
  lines.push(`Total: ${criteria.length} criteria`);
  lines.push(`  Critical: ${grouped.critical.length}`);
  lines.push(`  High: ${grouped.high.length}`);
  lines.push(`  Medium: ${grouped.medium.length}`);
  lines.push(`  Low: ${grouped.low.length}`);

  return lines.join('\n');
}
