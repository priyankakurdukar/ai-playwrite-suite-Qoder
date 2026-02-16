import fs from 'fs';
import path from 'path';
import { config } from '../config/config';
import { logger } from '../config/logger';
import { WorkflowDefinition, UIElement, Glue42Interaction } from '../agent/types';
import { z } from 'zod';

/**
 * Zod schema for validating workflow definitions
 */
const UIElementSchema = z.object({
  name: z.string(),
  selector: z.string(),
  type: z.enum(['input', 'button', 'select', 'checkbox', 'radio', 'text', 'table', 'modal']),
  required: z.boolean().optional(),
  dataField: z.string().optional(),
});

const Glue42InteractionSchema = z.object({
  type: z.enum(['method', 'stream', 'context', 'interop', 'channel']),
  name: z.string(),
  description: z.string(),
  args: z.record(z.unknown()).optional(),
});

const WorkflowStageSchema = z.object({
  name: z.string(),
  description: z.string(),
  uiElements: z.array(UIElementSchema),
  glue42Interactions: z.array(Glue42InteractionSchema).optional(),
});

const WorkflowDefinitionSchema = z.object({
  name: z.string(),
  description: z.string(),
  stages: z.array(WorkflowStageSchema),
});

/**
 * WorkflowLoader - Loads and manages workflow definitions
 * 
 * Loads workflow definitions from JSON files in the configured
 * workflows directory and provides access to them for scenario generation.
 */
class WorkflowLoader {
  private workflows: Map<string, WorkflowDefinition> = new Map();
  private workflowsPath: string;
  private loaded: boolean = false;

  constructor() {
    this.workflowsPath = config.paths.workflows;
    this.ensureDirectory();
  }

  /**
   * Ensure the workflows directory exists
   */
  private ensureDirectory(): void {
    if (!fs.existsSync(this.workflowsPath)) {
      fs.mkdirSync(this.workflowsPath, { recursive: true });
      logger.info(`Created workflows directory: ${this.workflowsPath}`);
    }
  }

  /**
   * Load all workflow definitions from the workflows directory
   */
  async loadAll(): Promise<WorkflowDefinition[]> {
    if (this.loaded) {
      return Array.from(this.workflows.values());
    }

    logger.info('Loading workflow definitions...');
    this.workflows.clear();

    try {
      const files = await fs.promises.readdir(this.workflowsPath);
      const jsonFiles = files.filter((f) => f.endsWith('.json'));

      for (const file of jsonFiles) {
        try {
          const workflow = await this.loadWorkflowFile(file);
          if (workflow) {
            this.workflows.set(workflow.name, workflow);
          }
        } catch (error) {
          logger.error(`Failed to load workflow: ${file}`, { error });
        }
      }

      this.loaded = true;
      logger.info(`Loaded ${this.workflows.size} workflow definitions`);
      return Array.from(this.workflows.values());
    } catch (error) {
      logger.error('Failed to load workflows', { error });
      return [];
    }
  }

  /**
   * Load a single workflow file
   */
  private async loadWorkflowFile(fileName: string): Promise<WorkflowDefinition | null> {
    const filePath = path.join(this.workflowsPath, fileName);
    
    try {
      const content = await fs.promises.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(content);

      // Validate against schema
      const validated = WorkflowDefinitionSchema.parse(parsed);
      
      logger.debug(`Loaded workflow: ${validated.name} from ${fileName}`);
      return validated as WorkflowDefinition;
    } catch (error) {
      if (error instanceof z.ZodError) {
        logger.error(`Workflow validation failed for ${fileName}`, {
          errors: error.errors,
        });
      } else {
        logger.error(`Failed to parse workflow file: ${fileName}`, { error });
      }
      return null;
    }
  }

  /**
   * Get a workflow by name
   * @param name - The workflow name
   * @returns The workflow definition or undefined if not found
   */
  async getWorkflow(name: string): Promise<WorkflowDefinition | undefined> {
    if (!this.loaded) {
      await this.loadAll();
    }
    return this.workflows.get(name);
  }

  /**
   * Get all loaded workflows
   */
  async getAll(): Promise<WorkflowDefinition[]> {
    if (!this.loaded) {
      await this.loadAll();
    }
    return Array.from(this.workflows.values());
  }

  /**
   * Get workflow names
   */
  async getWorkflowNames(): Promise<string[]> {
    if (!this.loaded) {
      await this.loadAll();
    }
    return Array.from(this.workflows.keys());
  }

  /**
   * Save a new workflow definition
   * @param workflow - The workflow to save
   */
  async saveWorkflow(workflow: WorkflowDefinition): Promise<void> {
    // Validate before saving
    WorkflowDefinitionSchema.parse(workflow);

    const fileName = `${workflow.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    const filePath = path.join(this.workflowsPath, fileName);

    await fs.promises.writeFile(
      filePath,
      JSON.stringify(workflow, null, 2),
      'utf-8'
    );

    this.workflows.set(workflow.name, workflow);
    logger.info(`Saved workflow: ${workflow.name}`);
  }

  /**
   * Delete a workflow by name
   * @param name - The workflow name to delete
   * @returns true if deleted, false if not found
   */
  async deleteWorkflow(name: string): Promise<boolean> {
    const workflow = this.workflows.get(name);
    if (!workflow) {
      return false;
    }

    const fileName = `${name.toLowerCase().replace(/\s+/g, '-')}.json`;
    const filePath = path.join(this.workflowsPath, fileName);

    try {
      await fs.promises.unlink(filePath);
      this.workflows.delete(name);
      logger.info(`Deleted workflow: ${name}`);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Reload all workflows (clear cache and reload from disk)
   */
  async reload(): Promise<WorkflowDefinition[]> {
    this.loaded = false;
    this.workflows.clear();
    return this.loadAll();
  }

  /**
   * Get all Glue42 interactions across all stages of a workflow
   */
  async getGlue42Interactions(
    workflowName: string
  ): Promise<Array<{ stageName: string } & Glue42Interaction>> {
    const workflow = await this.getWorkflow(workflowName);
    if (!workflow) {
      return [];
    }

    const interactions: Array<{ stageName: string } & Glue42Interaction> = [];

    for (const stage of workflow.stages) {
      if (stage.glue42Interactions) {
        for (const interaction of stage.glue42Interactions) {
          interactions.push({
            stageName: stage.name,
            ...interaction,
          });
        }
      }
    }

    return interactions;
  }

  /**
   * Get all UI elements across all stages of a workflow
   */
  async getUIElements(
    workflowName: string
  ): Promise<Array<{ stageName: string } & UIElement>> {
    const workflow = await this.getWorkflow(workflowName);
    if (!workflow) {
      return [];
    }

    const elements: Array<{ stageName: string } & UIElement> = [];

    for (const stage of workflow.stages) {
      for (const element of stage.uiElements) {
        elements.push({
          stageName: stage.name,
          ...element,
        });
      }
    }

    return elements;
  }
}

// Singleton instance
export const workflowLoader = new WorkflowLoader();
export default WorkflowLoader;
