import { config } from '../config/config';
import { logger } from '../config/logger';

/**
 * Chat message format for Ollama API
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Options for generate/chat requests
 */
export interface GenerateOptions {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  topK?: number;
  stream?: boolean;
}

/**
 * Ollama API response structure for generate endpoint
 */
interface OllamaGenerateResponse {
  model: string;
  created_at: string;
  response: string;
  done: boolean;
  context?: number[];
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

/**
 * Ollama API response structure for chat endpoint
 */
interface OllamaChatResponse {
  model: string;
  created_at: string;
  message: {
    role: string;
    content: string;
  };
  done: boolean;
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

/**
 * Ollama model information
 */
interface OllamaModelInfo {
  name: string;
  modified_at: string;
  size: number;
  digest: string;
}

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;
const DEFAULT_TIMEOUT_MS = 120000; // 2 minutes for local LLM

/**
 * Sleep utility for retry delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * OllamaClient - HTTP client for local Ollama LLM API
 * 
 * Provides methods for text generation, chat completions, and model management.
 * Designed as a drop-in replacement for OpenAI in this testing suite.
 */
class OllamaClient {
  private baseUrl: string;
  private model: string;
  private defaultTemperature: number;

  constructor() {
    this.baseUrl = config.ai.ollamaUrl || 'http://localhost:11434';
    this.model = config.ai.model || 'llama3';
    this.defaultTemperature = config.ai.temperature || 0.4;
  }

  /**
   * Check if Ollama server is running and available
   */
  async isAvailable(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch (error) {
      logger.warn('Ollama server not available', { 
        url: this.baseUrl,
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
   * List available models on the Ollama server
   */
  async listModels(): Promise<OllamaModelInfo[]> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error(`Failed to list models: ${response.status} ${response.statusText}`);
      }

      const data = await response.json() as { models: OllamaModelInfo[] };
      return data.models || [];
    } catch (error) {
      logger.error('Failed to list Ollama models', { error });
      return [];
    }
  }

  /**
   * Check if a specific model is available
   */
  async hasModel(modelName: string): Promise<boolean> {
    const models = await this.listModels();
    return models.some((m) => m.name === modelName || m.name.startsWith(`${modelName}:`));
  }

  /**
   * Generate text completion using the /api/generate endpoint
   * 
   * @param prompt - The prompt to generate from
   * @param options - Generation options
   * @returns The generated text
   */
  async generate(prompt: string, options: GenerateOptions = {}): Promise<string> {
    const requestBody = {
      model: this.model,
      prompt,
      stream: false,
      options: {
        temperature: options.temperature ?? this.defaultTemperature,
        num_predict: options.maxTokens ?? 4096,
        top_p: options.topP ?? 0.9,
        top_k: options.topK ?? 40,
      },
    };

    return this.callWithRetry(
      `${this.baseUrl}/api/generate`,
      requestBody,
      (data: OllamaGenerateResponse) => data.response,
    );
  }

  /**
   * Chat completion using the /api/chat endpoint
   * This is the primary method for scenario/criteria generation as it supports
   * system prompts and conversation history.
   * 
   * @param messages - Array of chat messages (system, user, assistant)
   * @param options - Generation options
   * @returns The assistant's response content
   */
  async chat(messages: ChatMessage[], options: GenerateOptions = {}): Promise<string> {
    const requestBody = {
      model: this.model,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      stream: false,
      options: {
        temperature: options.temperature ?? this.defaultTemperature,
        num_predict: options.maxTokens ?? 4096,
        top_p: options.topP ?? 0.9,
        top_k: options.topK ?? 40,
      },
    };

    return this.callWithRetry(
      `${this.baseUrl}/api/chat`,
      requestBody,
      (data: OllamaChatResponse) => data.message.content,
    );
  }

  /**
   * Internal method to make API calls with retry logic
   */
  private async callWithRetry<T, R>(
    url: string,
    body: object,
    extractResponse: (data: T) => R,
  ): Promise<R> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        logger.info(`Ollama API call attempt ${attempt}/${MAX_RETRIES}`, {
          url,
          model: this.model,
        });

        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Ollama API error: ${response.status} ${response.statusText} - ${errorText}`);
        }

        const data = await response.json() as T;
        const result = extractResponse(data);

        if (result === undefined || result === null || result === '') {
          throw new Error('Ollama returned an empty response');
        }

        logger.info('Ollama API call successful', { attempt });
        return result;
      } catch (error: unknown) {
        lastError = error instanceof Error ? error : new Error(String(error));
        logger.warn(`Ollama call failed on attempt ${attempt}: ${lastError.message}`);

        if (attempt < MAX_RETRIES) {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt - 1);
          logger.info(`Retrying in ${delay}ms...`);
          await sleep(delay);
        }
      }
    }

    throw new Error(
      `Ollama call failed after ${MAX_RETRIES} attempts: ${lastError?.message ?? 'Unknown error'}`,
    );
  }

  /**
   * Convenience method matching the OpenAI-style interface used in existing code.
   * This allows minimal changes to scenario-generator and acceptance-criteria.
   * 
   * @param messages - Array of chat messages with role and content
   * @param temperature - Generation temperature (0-1)
   * @returns The generated text content
   */
  async chatCompletion(
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
    temperature: number = 0.4,
  ): Promise<string> {
    return this.chat(messages, { temperature });
  }
}

// Singleton instance for use throughout the application
export const ollamaClient = new OllamaClient();

/**
 * Calls Ollama with retry logic - drop-in replacement for callOpenAIWithRetry
 * 
 * This function maintains the same signature as the original OpenAI function
 * to minimize changes in scenario-generator.ts and acceptance-criteria.ts.
 * 
 * @param messages - Array of chat messages
 * @param temperature - Generation temperature (default 0.4)
 * @returns The generated text content
 */
export async function callOllamaWithRetry(
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  temperature: number = 0.4,
): Promise<string> {
  return ollamaClient.chatCompletion(messages, temperature);
}

export default ollamaClient;
