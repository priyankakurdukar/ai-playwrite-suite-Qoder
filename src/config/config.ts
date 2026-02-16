import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const config = {
  ai: {
    provider: (process.env.AI_PROVIDER || 'ollama') as 'ollama' | 'openai',
    ollamaUrl: process.env.OLLAMA_URL || 'http://localhost:11434',
    model: process.env.AI_MODEL || 'llama3',
    temperature: parseFloat(process.env.AI_TEMPERATURE || '0.4'),
    // Legacy OpenAI support (deprecated)
    apiKey: process.env.OPENAI_API_KEY || '',
  },
  server: {
    port: parseInt(process.env.PORT || '3000', 10),
    host: process.env.HOST || 'localhost',
  },
  glue42: {
    gwURL: process.env.GLUE42_GW_URL || 'ws://localhost:8385',
    appName: process.env.GLUE42_APP_NAME || 'ai-test-suite',
    authToken: process.env.GLUE42_AUTH_TOKEN || '',
  },
  playwright: {
    baseURL: process.env.BASE_URL || 'http://localhost:8080',
    headless: process.env.HEADLESS === 'true',
    slowMo: parseInt(process.env.SLOW_MO || '500', 10),
    screenshotOnFailure: process.env.SCREENSHOT_ON_FAILURE !== 'false',
  },
  paths: {
    referentialData: path.resolve(process.env.REFERENTIAL_DATA_PATH || './data/referential'),
    scenarios: path.resolve('./data/scenarios'),
    results: path.resolve('./data/results'),
    workflows: path.resolve('./data/workflows'),
    generatedTests: path.resolve('./src/tests/generated'),
  },
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: process.env.LOG_FILE || './data/results/test-run.log',
  },
};
