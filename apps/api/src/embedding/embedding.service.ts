import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingProvider, EmbeddingProviderInfo } from './providers/embedding-provider.interface';
import { OpenAIEmbeddingProvider } from './providers/openai-embedding.provider';

@Injectable()
export class EmbeddingService {
  constructor(private readonly configService: ConfigService) {}

  getEnabledProviders(): EmbeddingProviderInfo[] {
    const providers: EmbeddingProviderInfo[] = [];
    const defaultProvider = this.configService.get<string>('embedding.defaultProvider');

    // Check OpenAI (reuses LLM OpenAI API key)
    const openaiKey = this.configService.get<string>('llm.openai.apiKey');
    if (openaiKey) {
      providers.push({
        name: 'openai',
        enabled: true,
        dimensions: 1536,
        isDefault: defaultProvider === 'openai',
      });
    }

    // Check Azure OpenAI (reuses LLM Azure OpenAI API key)
    const azureKey = this.configService.get<string>('llm.azure.apiKey');
    const azureEndpoint = this.configService.get<string>('llm.azure.endpoint');
    if (azureKey && azureEndpoint) {
      providers.push({
        name: 'azure_openai',
        enabled: true,
        dimensions: 1536,
        isDefault: defaultProvider === 'azure_openai' || defaultProvider === 'azure',
      });
    }

    // Check EY Incubator (reuses EY Incubator API key with OpenAI-compatible embeddings)
    const eyKey = this.configService.get<string>('llm.eyIncubator.apiKey');
    if (eyKey) {
      providers.push({
        name: 'ey_incubator',
        enabled: true,
        dimensions: 1536,
        isDefault: defaultProvider === 'ey_incubator',
      });
    }

    return providers;
  }

  getProvider(provider?: string): EmbeddingProvider {
    const targetProvider = provider || this.resolveDefaultProvider();

    switch (targetProvider) {
      case 'openai': {
        const apiKey = this.configService.get<string>('llm.openai.apiKey');
        if (!apiKey) throw new BadRequestException('OpenAI API key not configured');
        return new OpenAIEmbeddingProvider(apiKey);
      }

      case 'azure_openai':
      case 'azure': {
        const apiKey = this.configService.get<string>('llm.azure.apiKey');
        const endpoint = this.configService.get<string>('llm.azure.endpoint');
        const apiVersion = this.configService.get<string>('llm.azure.apiVersion') || '2024-02-01';
        if (!apiKey || !endpoint) {
          throw new BadRequestException('Azure OpenAI not fully configured for embeddings');
        }
        // Use text-embedding-ada-002 deployment via Azure OpenAI endpoint
        return new OpenAIEmbeddingProvider(apiKey, {
          baseURL: `${endpoint}/openai/deployments/text-embedding-ada-002`,
          defaultQuery: { 'api-version': apiVersion },
          defaultHeaders: { 'api-key': apiKey },
        });
      }

      case 'ey_incubator': {
        const apiKey = this.configService.get<string>('llm.eyIncubator.apiKey');
        if (!apiKey) throw new BadRequestException('EY Incubator API key not configured');
        const baseUrl = this.configService.get<string>('llm.eyIncubator.baseUrl')
          || 'https://eyq-incubator.america.fabric.ey.com/eyq/us/api/openai/deployments/gpt-5';
        // Use OpenAI-compatible embedding endpoint via EY Incubator gateway
        return new OpenAIEmbeddingProvider(apiKey, {
          baseURL: baseUrl.replace(/\/deployments\/[^/]+$/, ''),
          defaultHeaders: { 'api-key': apiKey },
        });
      }

      default:
        throw new BadRequestException(`Unsupported embedding provider: ${targetProvider}`);
    }
  }

  getDefaultProvider(): string {
    return this.resolveDefaultProvider();
  }

  /**
   * Resolve the default embedding provider by checking env config.
   * Priority: explicit setting > azure (if configured) > openai.
   */
  private resolveDefaultProvider(): string {
    const explicit = this.configService.get<string>('embedding.defaultProvider');
    if (explicit) return explicit;

    // Auto-detect: if Azure OpenAI keys are set, use azure_openai
    const azureKey = this.configService.get<string>('llm.azure.apiKey');
    const azureEndpoint = this.configService.get<string>('llm.azure.endpoint');
    if (azureKey && azureEndpoint) return 'azure_openai';

    return 'openai';
  }
}
