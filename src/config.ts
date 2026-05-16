/**
 * Configuration management for GitHub MCP Server
 * Handles environment variables with validation and defaults
 */

export interface Config {
  githubToken: string;
  githubApiUrl: string;
  rateLimitBuffer: number;
}

function getEnvVar(name: string, required: true): string;
function getEnvVar(name: string, required: false, defaultValue: string): string;
function getEnvVar(name: string, required: boolean, defaultValue?: string): string {
  const value = process.env[name];
  if (required && !value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value || defaultValue || '';
}

export function loadConfig(): Config {
  return {
    githubToken: getEnvVar('GITHUB_TOKEN', true),
    githubApiUrl: getEnvVar('GITHUB_API_URL', false, 'https://api.github.com'),
    rateLimitBuffer: parseInt(getEnvVar('RATE_LIMIT_BUFFER', false, '10'), 10),
  };
}

// Validate token format (basic check)
export function validateToken(token: string): boolean {
  // GitHub PATs typically start with 'ghp_', 'github_pat_', or 'gho_'
  const validPrefixes = ['ghp_', 'github_pat_', 'gho_', 'ghu_', 'ghs_'];
  return validPrefixes.some(prefix => token.startsWith(prefix));
}
