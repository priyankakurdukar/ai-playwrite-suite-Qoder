import { logger } from '../config/logger';
import { callOllamaWithRetry } from '../agent/ollama-client';
import { DryRunResult, StepResult, StageResult } from '../agent/types';

/**
 * Categories of test failures
 */
export type FailureCategory =
  | 'selector_not_found'
  | 'timeout'
  | 'assertion_mismatch'
  | 'network_error'
  | 'glue42_error'
  | 'data_validation'
  | 'navigation_error'
  | 'unknown';

/**
 * Analysis report for a test result
 */
export interface AnalysisReport {
  scenarioId: string;
  overallAssessment: string;
  failureCategory: FailureCategory;
  rootCause: string;
  suggestedFixes: string[];
  impactedAreas: string[];
  confidence: number;
  detailedAnalysis: StepAnalysis[];
  recommendations: string[];
  generatedAt: string;
}

/**
 * Analysis for a single step
 */
export interface StepAnalysis {
  stepOrder: number;
  action: string;
  status: string;
  issue?: string;
  suggestion?: string;
}

/**
 * ResultAnalyzer - AI-powered analysis of test execution results
 * 
 * Uses Ollama to analyze test failures and provide intelligent
 * suggestions for fixing issues.
 */
export class ResultAnalyzer {
  /**
   * Analyze a dry run result and generate an analysis report
   * @param result - The dry run result to analyze
   * @returns An analysis report with root cause and suggestions
   */
  async analyze(result: DryRunResult): Promise<AnalysisReport> {
    logger.info(`Analyzing test result for scenario: ${result.scenarioId}`, {
      status: result.overallStatus,
    });

    // If all passed, provide a simple success analysis
    if (result.overallStatus === 'pass') {
      return this.buildSuccessReport(result);
    }

    // Collect failed steps for analysis
    const failedSteps = this.collectFailedSteps(result);
    
    // Determine failure category from error patterns
    const failureCategory = this.categorizeFailure(failedSteps);

    // Use AI to analyze the failure
    const aiAnalysis = await this.performAIAnalysis(result, failedSteps, failureCategory);

    const report: AnalysisReport = {
      scenarioId: result.scenarioId,
      overallAssessment: aiAnalysis.assessment,
      failureCategory,
      rootCause: aiAnalysis.rootCause,
      suggestedFixes: aiAnalysis.fixes,
      impactedAreas: aiAnalysis.impactedAreas,
      confidence: aiAnalysis.confidence,
      detailedAnalysis: this.analyzeSteps(result),
      recommendations: aiAnalysis.recommendations,
      generatedAt: new Date().toISOString(),
    };

    logger.info(`Analysis completed for scenario: ${result.scenarioId}`, {
      failureCategory,
      confidence: report.confidence,
    });

    return report;
  }

  /**
   * Build a success report for passing tests
   */
  private buildSuccessReport(result: DryRunResult): AnalysisReport {
    return {
      scenarioId: result.scenarioId,
      overallAssessment: 'All tests passed successfully.',
      failureCategory: 'unknown',
      rootCause: 'N/A - All tests passed',
      suggestedFixes: [],
      impactedAreas: [],
      confidence: 1.0,
      detailedAnalysis: this.analyzeSteps(result),
      recommendations: [
        'Consider adding more edge case tests',
        'Review test coverage for negative scenarios',
        'Verify Glue42 integration under load conditions',
      ],
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Collect all failed steps from the result
   */
  private collectFailedSteps(result: DryRunResult): StepResult[] {
    const failed: StepResult[] = [];
    
    for (const stage of result.stageResults) {
      for (const step of stage.stepResults) {
        if (step.status === 'fail') {
          failed.push(step);
        }
      }
    }

    return failed;
  }

  /**
   * Categorize the failure based on error patterns
   */
  private categorizeFailure(failedSteps: StepResult[]): FailureCategory {
    for (const step of failedSteps) {
      const error = (step.error || step.actualResult).toLowerCase();

      if (error.includes('selector') || error.includes('locator') || error.includes('not found')) {
        return 'selector_not_found';
      }

      if (error.includes('timeout') || error.includes('exceeded')) {
        return 'timeout';
      }

      if (error.includes('expected') || error.includes('assert') || error.includes('mismatch')) {
        return 'assertion_mismatch';
      }

      if (error.includes('network') || error.includes('fetch') || error.includes('connection')) {
        return 'network_error';
      }

      if (error.includes('glue') || error.includes('interop') || error.includes('context')) {
        return 'glue42_error';
      }

      if (error.includes('validation') || error.includes('invalid') || error.includes('required')) {
        return 'data_validation';
      }

      if (error.includes('navigation') || error.includes('url') || error.includes('goto')) {
        return 'navigation_error';
      }
    }

    return 'unknown';
  }

  /**
   * Perform AI analysis using Ollama
   */
  private async performAIAnalysis(
    result: DryRunResult,
    failedSteps: StepResult[],
    category: FailureCategory
  ): Promise<{
    assessment: string;
    rootCause: string;
    fixes: string[];
    impactedAreas: string[];
    confidence: number;
    recommendations: string[];
  }> {
    const systemPrompt = `You are an expert QA engineer analyzing UI test failures for applications using Playwright and Glue42 (tick42glue).

Your task is to analyze the test failure and provide:
1. A brief overall assessment (1-2 sentences)
2. The root cause of the failure
3. Specific, actionable fixes (3-5 suggestions)
4. Areas of the application that might be impacted
5. A confidence score (0.0 to 1.0) for your analysis
6. General recommendations for improving test stability

## Context
- Glue42 is an enterprise desktop integration platform
- Tests may fail due to: UI changes, timing issues, Glue42 communication failures, or data issues
- Selectors should prefer data-testid attributes over CSS classes

Return your analysis as a JSON object with these fields:
{
  "assessment": "string",
  "rootCause": "string",
  "fixes": ["string"],
  "impactedAreas": ["string"],
  "confidence": number,
  "recommendations": ["string"]
}

Do not include markdown code fences.`;

    const userPrompt = `Analyze this test failure:

**Scenario**: ${result.scenarioTitle}
**Overall Status**: ${result.overallStatus}
**Failure Category**: ${category}
**Duration**: ${result.summary.duration}ms
**Passed Steps**: ${result.summary.passedSteps}/${result.summary.totalSteps}

**Failed Steps**:
${failedSteps.map((s) => `
Step ${s.stepOrder}: ${s.action}
  Expected: ${s.expectedResult}
  Actual: ${s.actualResult}
  Error: ${s.error || 'N/A'}
  Duration: ${s.duration}ms
`).join('\n')}

**Stage Results**:
${result.stageResults.map((s) => `- ${s.stageName}: ${s.status} (${s.stepResults.length} steps, ${s.duration}ms)`).join('\n')}

Provide your analysis as JSON.`;

    try {
      const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ];

      const rawResponse = await callOllamaWithRetry(messages);
      
      // Parse the JSON response
      let jsonStr = rawResponse.trim();
      const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (fenceMatch) {
        jsonStr = fenceMatch[1].trim();
      }

      const parsed = JSON.parse(jsonStr);

      return {
        assessment: parsed.assessment || 'Analysis failed to generate assessment',
        rootCause: parsed.rootCause || 'Unable to determine root cause',
        fixes: Array.isArray(parsed.fixes) ? parsed.fixes : [],
        impactedAreas: Array.isArray(parsed.impactedAreas) ? parsed.impactedAreas : [],
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.5,
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      };
    } catch (error) {
      logger.error('AI analysis failed', { error });
      
      // Return fallback analysis based on category
      return this.getFallbackAnalysis(category, failedSteps);
    }
  }

  /**
   * Get fallback analysis when AI fails
   */
  private getFallbackAnalysis(
    category: FailureCategory,
    failedSteps: StepResult[]
  ): {
    assessment: string;
    rootCause: string;
    fixes: string[];
    impactedAreas: string[];
    confidence: number;
    recommendations: string[];
  } {
    const categoryAnalysis: Record<FailureCategory, {
      assessment: string;
      rootCause: string;
      fixes: string[];
    }> = {
      selector_not_found: {
        assessment: 'Test failed due to element selector issues.',
        rootCause: 'UI element selectors may have changed or elements may not be present.',
        fixes: [
          'Update CSS selectors to match current UI structure',
          'Use data-testid attributes for more stable selectors',
          'Add wait conditions before interacting with elements',
          'Check if the element is inside an iframe or shadow DOM',
        ],
      },
      timeout: {
        assessment: 'Test failed due to timeout waiting for conditions.',
        rootCause: 'Page load or element rendering took longer than expected.',
        fixes: [
          'Increase timeout values in wait conditions',
          'Check network conditions and API response times',
          'Add explicit waits for dynamic content',
          'Verify the application is fully loaded before proceeding',
        ],
      },
      assertion_mismatch: {
        assessment: 'Test failed due to unexpected element content or state.',
        rootCause: 'Element content or application state did not match expectations.',
        fixes: [
          'Update expected values to match current behavior',
          'Add fuzzy matching for dynamic content',
          'Check for localization or formatting differences',
          'Verify test data is correctly initialized',
        ],
      },
      network_error: {
        assessment: 'Test failed due to network communication issues.',
        rootCause: 'API calls or network requests failed or timed out.',
        fixes: [
          'Check API endpoint availability',
          'Add retry logic for network operations',
          'Verify authentication tokens are valid',
          'Check for CORS or firewall issues',
        ],
      },
      glue42_error: {
        assessment: 'Test failed due to Glue42 integration issues.',
        rootCause: 'Glue42 interop methods, contexts, or channels failed.',
        fixes: [
          'Verify Glue42 Desktop is running',
          'Check Glue42 method names and arguments',
          'Ensure shared contexts are properly initialized',
          'Verify target application is registered with Glue42',
        ],
      },
      data_validation: {
        assessment: 'Test failed due to data validation errors.',
        rootCause: 'Input data did not meet validation requirements.',
        fixes: [
          'Check test data against validation rules',
          'Ensure required fields are populated',
          'Verify data formats match expected patterns',
          'Update mock data generation rules',
        ],
      },
      navigation_error: {
        assessment: 'Test failed due to page navigation issues.',
        rootCause: 'Navigation to expected URL failed or was blocked.',
        fixes: [
          'Verify target URL is accessible',
          'Check for authentication redirects',
          'Handle popup blockers and new window navigation',
          'Wait for navigation to complete before proceeding',
        ],
      },
      unknown: {
        assessment: 'Test failed due to an unidentified issue.',
        rootCause: 'The failure cause could not be automatically determined.',
        fixes: [
          'Review detailed step logs for more information',
          'Check application logs for error messages',
          'Verify test environment is correctly configured',
          'Try running the test with headed browser for visual debugging',
        ],
      },
    };

    const analysis = categoryAnalysis[category];
    const firstFailedStep = failedSteps[0];

    return {
      ...analysis,
      impactedAreas: firstFailedStep
        ? [`Step ${firstFailedStep.stepOrder}: ${firstFailedStep.action}`]
        : ['Unknown step'],
      confidence: 0.6,
      recommendations: [
        'Add more detailed logging to identify issues',
        'Consider using visual regression testing',
        'Review test stability patterns',
      ],
    };
  }

  /**
   * Analyze individual steps
   */
  private analyzeSteps(result: DryRunResult): StepAnalysis[] {
    const analyses: StepAnalysis[] = [];

    for (const stage of result.stageResults) {
      for (const step of stage.stepResults) {
        const analysis: StepAnalysis = {
          stepOrder: step.stepOrder,
          action: step.action,
          status: step.status,
        };

        if (step.status === 'fail') {
          analysis.issue = step.error || 'Step failed';
          analysis.suggestion = this.getSuggestionForStep(step);
        } else if (step.status === 'warning') {
          analysis.issue = 'Result mismatch';
          analysis.suggestion = 'Review expected vs actual values';
        }

        analyses.push(analysis);
      }
    }

    return analyses;
  }

  /**
   * Get a suggestion for a specific failed step
   */
  private getSuggestionForStep(step: StepResult): string {
    const error = (step.error || '').toLowerCase();

    if (error.includes('timeout')) {
      return 'Increase timeout or add explicit wait';
    }

    if (error.includes('selector') || error.includes('locator')) {
      return 'Update selector or use more stable locator strategy';
    }

    if (error.includes('glue')) {
      return 'Check Glue42 connection and method availability';
    }

    if (error.includes('navigation')) {
      return 'Verify URL and wait for page load';
    }

    return 'Review step configuration and application state';
  }

  /**
   * Generate a human-readable summary of the analysis
   */
  formatReport(report: AnalysisReport): string {
    const lines: string[] = [];

    lines.push('# Test Analysis Report');
    lines.push(`Generated: ${report.generatedAt}`);
    lines.push('');
    lines.push(`## Overall Assessment`);
    lines.push(report.overallAssessment);
    lines.push('');
    lines.push(`## Failure Category: ${report.failureCategory}`);
    lines.push(`Confidence: ${(report.confidence * 100).toFixed(0)}%`);
    lines.push('');
    lines.push(`## Root Cause`);
    lines.push(report.rootCause);
    lines.push('');

    if (report.suggestedFixes.length > 0) {
      lines.push(`## Suggested Fixes`);
      report.suggestedFixes.forEach((fix, i) => {
        lines.push(`${i + 1}. ${fix}`);
      });
      lines.push('');
    }

    if (report.impactedAreas.length > 0) {
      lines.push(`## Impacted Areas`);
      report.impactedAreas.forEach((area) => {
        lines.push(`- ${area}`);
      });
      lines.push('');
    }

    if (report.recommendations.length > 0) {
      lines.push(`## Recommendations`);
      report.recommendations.forEach((rec) => {
        lines.push(`- ${rec}`);
      });
      lines.push('');
    }

    lines.push(`## Detailed Step Analysis`);
    for (const step of report.detailedAnalysis) {
      const statusIcon = step.status === 'pass' ? '[PASS]' : step.status === 'fail' ? '[FAIL]' : '[WARN]';
      lines.push(`${statusIcon} Step ${step.stepOrder}: ${step.action}`);
      if (step.issue) {
        lines.push(`  Issue: ${step.issue}`);
      }
      if (step.suggestion) {
        lines.push(`  Suggestion: ${step.suggestion}`);
      }
    }

    return lines.join('\n');
  }
}

// Singleton instance
export const resultAnalyzer = new ResultAnalyzer();
export default ResultAnalyzer;
