#!/usr/bin/env node
/**
 * GitHub MCP Server
 * Production-ready MCP server implementation for GitHub API
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { loadConfig, validateToken } from './config.js';
import { GitHubClient, GitHubError, RateLimitError } from './github-client.js';

// Validation schemas for tool arguments
const ListReposSchema = z.object({
  type: z.enum(['all', 'owner', 'member']).optional().default('owner'),
  sort: z.enum(['created', 'updated', 'pushed', 'full_name']).optional().default('updated'),
  direction: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.number().int().min(1).optional().default(1),
  perPage: z.number().int().min(1).max(100).optional().default(30),
});

const GetRepoSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
});

const ListIssuesSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  state: z.enum(['open', 'closed', 'all']).optional().default('open'),
  sort: z.enum(['created', 'updated', 'comments']).optional().default('created'),
  direction: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.number().int().min(1).optional().default(1),
  perPage: z.number().int().min(1).max(100).optional().default(30),
});

const GetIssueSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  issueNumber: z.number().int().min(1),
});

const CreateIssueSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  title: z.string().min(1),
  body: z.string().optional(),
  labels: z.array(z.string()).optional(),
  assignees: z.array(z.string()).optional(),
});

const ListPullRequestsSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  state: z.enum(['open', 'closed', 'all']).optional().default('open'),
  sort: z.enum(['created', 'updated', 'popularity', 'long-running']).optional().default('created'),
  direction: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.number().int().min(1).optional().default(1),
  perPage: z.number().int().min(1).max(100).optional().default(30),
});

const GetPullRequestSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  pullNumber: z.number().int().min(1),
});

const GetContentsSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  path: z.string().optional().default(''),
  ref: z.string().optional(),
});

const CreateRepositorySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  private: z.boolean().optional().default(false),
  autoInit: z.boolean().optional().default(false),
  gitignoreTemplate: z.string().optional(),
  licenseTemplate: z.string().optional(),
});

class GitHubMcpServer {
  private server: Server;
  private client: GitHubClient;

  constructor() {
    // Load and validate configuration
    const config = loadConfig();
    
    if (!validateToken(config.githubToken)) {
      console.warn('Warning: GitHub token format may be invalid. Expected prefix: ghp_, github_pat_, gho_, etc.');
    }

    this.client = new GitHubClient(config);

    this.server = new Server(
      {
        name: 'github-mcp-server',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
          resources: {},
        },
      }
    );

    this.setupHandlers();
    this.setupErrorHandling();
  }

  private setupErrorHandling(): void {
    this.server.onerror = (error) => {
      console.error('[MCP Error]', error);
    };

    process.on('SIGINT', async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  private setupHandlers(): void {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: [
          {
            name: 'list_repositories',
            description: 'List repositories for the authenticated user',
            inputSchema: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: ['all', 'owner', 'member'],
                  description: 'Filter by repository type',
                  default: 'owner',
                },
                sort: {
                  type: 'string',
                  enum: ['created', 'updated', 'pushed', 'full_name'],
                  description: 'Sort field',
                  default: 'updated',
                },
                direction: {
                  type: 'string',
                  enum: ['asc', 'desc'],
                  description: 'Sort direction',
                  default: 'desc',
                },
                page: {
                  type: 'number',
                  description: 'Page number',
                  default: 1,
                },
                perPage: {
                  type: 'number',
                  description: 'Results per page (max 100)',
                  default: 30,
                },
              },
            },
          },
          {
            name: 'get_repository',
            description: 'Get details of a specific repository',
            inputSchema: {
              type: 'object',
              properties: {
                owner: {
                  type: 'string',
                  description: 'Repository owner username or organization',
                },
                repo: {
                  type: 'string',
                  description: 'Repository name',
                },
              },
              required: ['owner', 'repo'],
            },
          },
          {
            name: 'list_issues',
            description: 'List issues for a repository',
            inputSchema: {
              type: 'object',
              properties: {
                owner: {
                  type: 'string',
                  description: 'Repository owner',
                },
                repo: {
                  type: 'string',
                  description: 'Repository name',
                },
                state: {
                  type: 'string',
                  enum: ['open', 'closed', 'all'],
                  description: 'Issue state filter',
                  default: 'open',
                },
                sort: {
                  type: 'string',
                  enum: ['created', 'updated', 'comments'],
                  description: 'Sort field',
                  default: 'created',
                },
                direction: {
                  type: 'string',
                  enum: ['asc', 'desc'],
                  description: 'Sort direction',
                  default: 'desc',
                },
                page: {
                  type: 'number',
                  description: 'Page number',
                  default: 1,
                },
                perPage: {
                  type: 'number',
                  description: 'Results per page (max 100)',
                  default: 30,
                },
              },
              required: ['owner', 'repo'],
            },
          },
          {
            name: 'get_issue',
            description: 'Get details of a specific issue',
            inputSchema: {
              type: 'object',
              properties: {
                owner: {
                  type: 'string',
                  description: 'Repository owner',
                },
                repo: {
                  type: 'string',
                  description: 'Repository name',
                },
                issueNumber: {
                  type: 'number',
                  description: 'Issue number',
                },
              },
              required: ['owner', 'repo', 'issueNumber'],
            },
          },
          {
            name: 'create_issue',
            description: 'Create a new issue in a repository',
            inputSchema: {
              type: 'object',
              properties: {
                owner: {
                  type: 'string',
                  description: 'Repository owner',
                },
                repo: {
                  type: 'string',
                  description: 'Repository name',
                },
                title: {
                  type: 'string',
                  description: 'Issue title',
                },
                body: {
                  type: 'string',
                  description: 'Issue body (markdown supported)',
                },
                labels: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Labels to apply',
                },
                assignees: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Usernames to assign',
                },
              },
              required: ['owner', 'repo', 'title'],
            },
          },
          {
            name: 'list_pull_requests',
            description: 'List pull requests for a repository',
            inputSchema: {
              type: 'object',
              properties: {
                owner: {
                  type: 'string',
                  description: 'Repository owner',
                },
                repo: {
                  type: 'string',
                  description: 'Repository name',
                },
                state: {
                  type: 'string',
                  enum: ['open', 'closed', 'all'],
                  description: 'PR state filter',
                  default: 'open',
                },
                sort: {
                  type: 'string',
                  enum: ['created', 'updated', 'popularity', 'long-running'],
                  description: 'Sort field',
                  default: 'created',
                },
                direction: {
                  type: 'string',
                  enum: ['asc', 'desc'],
                  description: 'Sort direction',
                  default: 'desc',
                },
                page: {
                  type: 'number',
                  description: 'Page number',
                  default: 1,
                },
                perPage: {
                  type: 'number',
                  description: 'Results per page (max 100)',
                  default: 30,
                },
              },
              required: ['owner', 'repo'],
            },
          },
          {
            name: 'get_pull_request',
            description: 'Get details of a specific pull request',
            inputSchema: {
              type: 'object',
              properties: {
                owner: {
                  type: 'string',
                  description: 'Repository owner',
                },
                repo: {
                  type: 'string',
                  description: 'Repository name',
                },
                pullNumber: {
                  type: 'number',
                  description: 'Pull request number',
                },
              },
              required: ['owner', 'repo', 'pullNumber'],
            },
          },
          {
            name: 'get_contents',
            description: 'Get repository contents (files and directories)',
            inputSchema: {
              type: 'object',
              properties: {
                owner: {
                  type: 'string',
                  description: 'Repository owner',
                },
                repo: {
                  type: 'string',
                  description: 'Repository name',
                },
                path: {
                  type: 'string',
                  description: 'Path to file or directory (empty for root)',
                  default: '',
                },
                ref: {
                  type: 'string',
                  description: 'Git ref (branch, tag, or commit SHA)',
                },
              },
              required: ['owner', 'repo'],
            },
          },
          {
            name: 'create_repository',
            description: 'Create a new repository for the authenticated user',
            inputSchema: {
              type: 'object',
              properties: {
                name: {
                  type: 'string',
                  description: 'Repository name',
                },
                description: {
                  type: 'string',
                  description: 'Repository description',
                },
                private: {
                  type: 'boolean',
                  description: 'Whether the repository should be private',
                  default: false,
                },
                autoInit: {
                  type: 'boolean',
                  description: 'Initialize with a README',
                  default: false,
                },
                gitignoreTemplate: {
                  type: 'string',
                  description: 'Gitignore template name (e.g., Node)',
                },
                licenseTemplate: {
                  type: 'string',
                  description: 'License template (e.g., mit, apache-2.0)',
                },
              },
              required: ['name'],
            },
          },
        ],
      };
    });

    // Handle tool calls
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'list_repositories': {
            const parsed = ListReposSchema.parse(args);
            const result = await this.client.listRepositories(
              parsed.type,
              parsed.sort,
              parsed.direction,
              parsed.page,
              parsed.perPage
            );
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'get_repository': {
            const parsed = GetRepoSchema.parse(args);
            const result = await this.client.getRepository(parsed.owner, parsed.repo);
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'list_issues': {
            const parsed = ListIssuesSchema.parse(args);
            const result = await this.client.listIssues(
              parsed.owner,
              parsed.repo,
              parsed.state,
              parsed.sort,
              parsed.direction,
              parsed.page,
              parsed.perPage
            );
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'get_issue': {
            const parsed = GetIssueSchema.parse(args);
            const result = await this.client.getIssue(
              parsed.owner,
              parsed.repo,
              parsed.issueNumber
            );
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'create_issue': {
            const parsed = CreateIssueSchema.parse(args);
            const result = await this.client.createIssue(parsed.owner, parsed.repo, {
              title: parsed.title,
              body: parsed.body,
              labels: parsed.labels,
              assignees: parsed.assignees,
            });
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'list_pull_requests': {
            const parsed = ListPullRequestsSchema.parse(args);
            const result = await this.client.listPullRequests(
              parsed.owner,
              parsed.repo,
              parsed.state,
              parsed.sort,
              parsed.direction,
              parsed.page,
              parsed.perPage
            );
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'get_pull_request': {
            const parsed = GetPullRequestSchema.parse(args);
            const result = await this.client.getPullRequest(
              parsed.owner,
              parsed.repo,
              parsed.pullNumber
            );
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'get_contents': {
            const parsed = GetContentsSchema.parse(args);
            const result = await this.client.getContents(
              parsed.owner,
              parsed.repo,
              parsed.path,
              parsed.ref
            );
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          case 'create_repository': {
            const parsed = CreateRepositorySchema.parse(args);
            const result = await this.client.createRepository({
              name: parsed.name,
              description: parsed.description,
              private: parsed.private,
              auto_init: parsed.autoInit,
              gitignore_template: parsed.gitignoreTemplate,
              license_template: parsed.licenseTemplate,
            });
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(result, null, 2),
                },
              ],
            };
          }

          default:
            throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        }
      } catch (error) {
        // Handle Zod validation errors
        if (error instanceof z.ZodError) {
          throw new McpError(
            ErrorCode.InvalidParams,
            `Validation error: ${error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ')}`
          );
        }

        // Handle GitHub API errors
        if (error instanceof RateLimitError) {
          throw new McpError(
            ErrorCode.InternalError,
            `GitHub rate limit exceeded. Resets at: ${error.resetTime.toISOString()}`
          );
        }

        if (error instanceof GitHubError) {
          throw new McpError(
            ErrorCode.InternalError,
            `GitHub API error (${error.statusCode}): ${error.message}`
          );
        }

        // Re-throw unknown errors
        throw error;
      }
    });

    // List available resources
    this.server.setRequestHandler(ListResourcesRequestSchema, async () => {
      return {
        resources: [
          {
            uri: 'github://user',
            name: 'Authenticated User',
            mimeType: 'application/json',
            description: 'Information about the currently authenticated GitHub user',
          },
          {
            uri: 'github://rate-limit',
            name: 'Rate Limit Status',
            mimeType: 'application/json',
            description: 'Current GitHub API rate limit status',
          },
        ],
      };
    });

    // Read resource content
    this.server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
      const { uri } = request.params;

      try {
        switch (uri) {
          case 'github://user': {
            const user = await this.client.getAuthenticatedUser();
            return {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: JSON.stringify(user, null, 2),
                },
              ],
            };
          }

          case 'github://rate-limit': {
            const rateLimit = this.client.getRateLimitStatus();
            if (!rateLimit) {
              return {
                contents: [
                  {
                    uri,
                    mimeType: 'application/json',
                    text: JSON.stringify(
                      { message: 'Rate limit status not yet available. Make an API call first.' },
                      null,
                      2
                    ),
                  },
                ],
              };
            }
            return {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: JSON.stringify(rateLimit, null, 2),
                },
              ],
            };
          }

          default:
            throw new McpError(ErrorCode.InvalidRequest, `Unknown resource: ${uri}`);
        }
      } catch (error) {
        if (error instanceof GitHubError) {
          throw new McpError(
            ErrorCode.InternalError,
            `GitHub API error: ${error.message}`
          );
        }
        throw error;
      }
    });
  }

  async run(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('GitHub MCP Server running on stdio');
  }
}

// Start the server
const server = new GitHubMcpServer();
server.run().catch(console.error);
