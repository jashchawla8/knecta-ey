import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { loadEnvConfig } from '../config/env.js';
import { loadConfig } from '../config/store.js';

export function getChatModel(
  provider?: string,
  model?: string,
): BaseChatModel {
  const env = loadEnvConfig();
  const config = loadConfig();
  const target = provider || config.defaultProvider || env.llmProvider || 'openai';

  switch (target) {
    case 'openai': {
      const apiKey = env.openaiApiKey;
      if (!apiKey) throw new Error('OPENAI_API_KEY not set');
      return new ChatOpenAI({
        openAIApiKey: apiKey,
        modelName: model || config.defaultModel || env.openaiModel || 'gpt-4o',
        temperature: 0,
        maxRetries: 3,
      });
    }
    case 'anthropic': {
      const apiKey = env.anthropicApiKey;
      if (!apiKey) throw new Error('ANTHROPIC_API_KEY not set');
      return new ChatAnthropic({
        anthropicApiKey: apiKey,
        modelName:
          model || config.defaultModel || env.anthropicModel || 'claude-sonnet-4-5-20250929',
        temperature: 0,
        maxRetries: 3,
      });
    }
    case 'azure':
    case 'azure_openai': {
      const apiKey = env.azureOpenaiApiKey;
      const endpoint = env.azureOpenaiEndpoint;
      const deployment = env.azureOpenaiDeployment;
      if (!apiKey || !endpoint)
        throw new Error('AZURE_OPENAI_API_KEY and AZURE_OPENAI_ENDPOINT required');
      return new ChatOpenAI({
        configuration: {
          apiKey,
          baseURL: `${endpoint}/openai/deployments/${deployment || 'gpt-4o'}`,
          defaultQuery: {
            'api-version': env.azureOpenaiApiVersion || '2024-02-01',
          },
          defaultHeaders: { 'api-key': apiKey },
        },
        modelName: model || deployment || 'gpt-4o',
        temperature: 0,
        maxRetries: 3,
      });
    }
    default:
      throw new Error(`Unsupported LLM provider: ${target}`);
  }
}
