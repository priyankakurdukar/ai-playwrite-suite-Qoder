#!/usr/bin/env ts-node

import { config } from '../config/config';
import { logger } from '../config/logger';
import { dataStore } from '../data/data-store';
import { referentialStore } from '../data/referential-data';
import { mockGenerator } from '../data/mock-data';
import { TestExecutor } from '../agent/test-executor';
import { ResultAnalyzer } from '../agent/result-analyzer';
import { glueBridge } from '../glue/glue-bridge';
import { TestScenario, DryRunResult } from '../agent/types';

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help')) {
    printUsage();
    process.exit(0);
  }

  const scenarioId = args[0];
  const flags = parseFlags(args.slice(1));

  logger.info(`Starting CLI dry run for scenario: ${scenarioId}`);

  try {
    // Ensure directories exist
    await dataStore.ensureDirectories();

    // Load referential data
    await referentialStore.loadAll();
    logger.info('Referential data loaded');

    // Load scenario
    const scenario = await dataStore.loadScenario(scenarioId);
    if (!scenario) {
      logger.error(`Scenario not found: ${scenarioId}`);
      console.error(`Error: Scenario "${scenarioId}" not found.`);
      console.error('Use --list to see available scenarios.');
      process.exit(1);
    }

    if (flags.list) {
      await listScenarios();
      process.exit(0);
    }

    console.log(`\n========================================`);
    console.log(`  DRY RUN: ${scenario.title}`);
    console.log(`========================================`);
    console.log(`  Workflow: ${scenario.workflowName}`);
    console.log(`  Stages: ${scenario.stages.length}`);
    console.log(`  Steps: ${scenario.testSteps.length}`);
    console.log(`  Status: ${scenario.status}`);
    console.log(`========================================\n`);

    // Generate mock data with any overrides from CLI
    const overrides = parseDataOverrides(flags.data);
    if (Object.keys(overrides).length > 0) {
      console.log('Data overrides applied:');
      for (const [key, value] of Object.entries(overrides)) {
        console.log(`  ${key}: ${value}`);
      }
      console.log('');
    }

    // Show data requirements
    console.log('Data Requirements:');
    for (const req of scenario.dataRequirements) {
      const marker = req.type === 'referential' ? '[REF]' : '[MOCK]';
      const editMarker = req.editable ? ' (editable)' : ' (fixed)';
      const value = overrides[req.field] || req.defaultValue || 'auto-generated';
      console.log(`  ${marker} ${req.field}: ${value}${editMarker}`);
    }
    console.log('');

    // Initialize Glue42 bridge
    if (flags.mockGlue) {
      glueBridge.enableMockMode();
      logger.info('Glue42 running in mock mode');
      console.log('Glue42: Mock mode enabled\n');
    } else {
      try {
        await glueBridge.initialize();
        console.log('Glue42: Connected\n');
      } catch {
        logger.warn('Glue42 connection failed, falling back to mock mode');
        glueBridge.enableMockMode();
        console.log('Glue42: Mock mode (connection failed)\n');
      }
    }

    // Execute dry run
    const executor = new TestExecutor();
    console.log('Executing dry run...\n');

    const progressHandler = (update: { stage: string; step: number; status: string; message: string }) => {
      const icon = update.status === 'pass' ? '[PASS]' : update.status === 'fail' ? '[FAIL]' : '[....]';
      console.log(`  ${icon} Stage: ${update.stage} | Step ${update.step}: ${update.message}`);
    };

    const result = await executor.execute(scenario, {
      dataOverrides: overrides,
      onProgress: progressHandler,
      headless: flags.headless,
      slowMo: flags.slowMo,
    });

    // Display results
    console.log('\n========================================');
    console.log('  RESULTS');
    console.log('========================================');
    console.log(`  Overall: ${formatStatus(result.overallStatus)}`);
    console.log(`  Duration: ${result.summary.duration}ms`);
    console.log(`  Stages: ${result.summary.passedStages}/${result.summary.totalStages} passed`);
    console.log(`  Steps: ${result.summary.passedSteps}/${result.summary.totalSteps} passed`);
    console.log('========================================\n');

    // Detailed stage results
    for (const stage of result.stageResults) {
      console.log(`  Stage: ${stage.stageName} - ${formatStatus(stage.status)}`);
      for (const step of stage.stepResults) {
        const icon = step.status === 'pass' ? '  [PASS]' : step.status === 'fail' ? '  [FAIL]' : '  [WARN]';
        console.log(`    ${icon} Step ${step.stepOrder}: ${step.action}`);
        console.log(`           Expected: ${step.expectedResult}`);
        console.log(`           Actual:   ${step.actualResult}`);
        if (step.error) {
          console.log(`           Error:    ${step.error}`);
        }
      }
      console.log('');
    }

    // Save results
    await dataStore.saveResult(result);
    console.log(`Results saved. ID: ${result.scenarioId}`);

    // AI Analysis (if requested)
    if (flags.analyze) {
      console.log('\nRunning AI analysis...');
      const analyzer = new ResultAnalyzer();
      const analysis = await analyzer.analyze(result);
      console.log('\n--- AI Analysis ---');
      console.log(analysis);
    }

    // Cleanup
    await glueBridge.disconnect();

    process.exit(result.overallStatus === 'pass' ? 0 : 1);
  } catch (error) {
    logger.error('Dry run failed', { error });
    console.error(`\nFatal error: ${error instanceof Error ? error.message : String(error)}`);
    await glueBridge.disconnect();
    process.exit(2);
  }
}

async function listScenarios(): Promise<void> {
  const scenarios = await dataStore.listScenarios();
  if (scenarios.length === 0) {
    console.log('No scenarios found. Use the web interface or generate command to create scenarios.');
    return;
  }
  console.log('\nAvailable Scenarios:');
  console.log('-------------------');
  for (const s of scenarios) {
    console.log(`  ${s.id} | ${s.title} | ${s.workflowName} | ${s.status}`);
  }
  console.log('');
}

function formatStatus(status: string): string {
  switch (status) {
    case 'pass': return 'PASSED';
    case 'fail': return 'FAILED';
    case 'partial': return 'PARTIAL';
    default: return status.toUpperCase();
  }
}

interface CLIFlags {
  list: boolean;
  analyze: boolean;
  headless: boolean;
  mockGlue: boolean;
  slowMo: number;
  data: string[];
}

function parseFlags(args: string[]): CLIFlags {
  const flags: CLIFlags = {
    list: false,
    analyze: false,
    headless: false,
    mockGlue: false,
    slowMo: 500,
    data: [],
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--list':
        flags.list = true;
        break;
      case '--analyze':
        flags.analyze = true;
        break;
      case '--headless':
        flags.headless = true;
        break;
      case '--mock-glue':
        flags.mockGlue = true;
        break;
      case '--slow-mo':
        flags.slowMo = parseInt(args[++i] || '500', 10);
        break;
      case '--data':
        flags.data.push(args[++i] || '');
        break;
    }
  }

  return flags;
}

function parseDataOverrides(dataArgs: string[]): Record<string, string> {
  const overrides: Record<string, string> = {};
  for (const arg of dataArgs) {
    const eqIndex = arg.indexOf('=');
    if (eqIndex > 0) {
      const key = arg.substring(0, eqIndex).trim();
      const value = arg.substring(eqIndex + 1).trim();
      overrides[key] = value;
    }
  }
  return overrides;
}

function printUsage(): void {
  console.log(`
AI Playwright Suite - Dry Run CLI

Usage:
  npx ts-node src/cli/dry-run.ts <scenario-id> [options]

Options:
  --list          List all available scenarios
  --analyze       Run AI analysis on results after completion
  --headless      Run browser in headless mode
  --mock-glue     Use mock Glue42 (no real connection)
  --slow-mo <ms>  Slow down actions by ms (default: 500)
  --data <k=v>    Override mock data field (repeatable)
  --help          Show this help message

Examples:
  npx ts-node src/cli/dry-run.ts --list
  npx ts-node src/cli/dry-run.ts scenario-123
  npx ts-node src/cli/dry-run.ts scenario-123 --mock-glue --headless
  npx ts-node src/cli/dry-run.ts scenario-123 --data "username=testuser" --data "amount=1000"
  npx ts-node src/cli/dry-run.ts scenario-123 --analyze
`);
}

main();
