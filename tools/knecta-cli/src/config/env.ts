export interface EnvConfig {
  llmProvider?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  anthropicApiKey?: string;
  anthropicModel?: string;
  azureOpenaiApiKey?: string;
  azureOpenaiEndpoint?: string;
  azureOpenaiDeployment?: string;
  azureOpenaiApiVersion?: string;
  eyIncubatorApiKey?: string;
  eyIncubatorBaseUrl?: string;
  eyIncubatorModel?: string;
  knectaDbUrl?: string;
  encryptionKey?: string;
}

export function loadEnvConfig(): EnvConfig {
  return {
    llmProvider: process.env.LLM_DEFAULT_PROVIDER || undefined,
    openaiApiKey: process.env.OPENAI_API_KEY || undefined,
    openaiModel: process.env.OPENAI_MODEL || undefined,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
    anthropicModel: process.env.ANTHROPIC_MODEL || undefined,
    azureOpenaiApiKey: process.env.AZURE_OPENAI_API_KEY || undefined,
    azureOpenaiEndpoint: process.env.AZURE_OPENAI_ENDPOINT || undefined,
    azureOpenaiDeployment: process.env.AZURE_OPENAI_DEPLOYMENT || undefined,
    azureOpenaiApiVersion: process.env.AZURE_OPENAI_API_VERSION || undefined,
    eyIncubatorApiKey: process.env.EY_INCUBATOR_API_KEY || undefined,
    eyIncubatorBaseUrl: process.env.EY_INCUBATOR_BASE_URL || undefined,
    eyIncubatorModel: process.env.EY_INCUBATOR_MODEL || undefined,
    knectaDbUrl: process.env.KNECTA_DB_URL || undefined,
    encryptionKey: process.env.ENCRYPTION_KEY || undefined,
  };
}
