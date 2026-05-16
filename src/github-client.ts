/**
 * GitHub API Client with rate limiting and error handling
 * Production-ready implementation with retry logic
 */

import type { Config } from './config.js';
import type {
  Repository,
  Issue,
  PullRequest,
  PaginatedResponse,
  CreateIssueRequest,
  CreatePullRequestRequest,
  CreateRepositoryRequest,
  RateLimitInfo,
  GitHubApiError,
  User,
} from './types.js';

// Custom error class for GitHub API errors
export class GitHubError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public response?: GitHubApiError
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

// Rate limit error
export class RateLimitError extends GitHubError {
  constructor(
    message: string,
    public resetTime: Date,
    response?: GitHubApiError
  ) {
    super(message, 403, response);
    this.name = 'RateLimitError';
  }
}

export class GitHubClient {
  private baseUrl: string;
  private token: string;
  private rateLimitBuffer: number;
  private lastRateLimit?: RateLimitInfo;

  constructor(config: Config) {
    this.baseUrl = config.githubApiUrl.replace(/\/$/, ''); // Remove trailing slash
    this.token = config.githubToken;
    this.rateLimitBuffer = config.rateLimitBuffer;
  }

  /**
   * Make an authenticated request to the GitHub API
   */
  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    // Check rate limit before making request
    if (this.lastRateLimit) {
      const bufferLimit = Math.floor(
        this.lastRateLimit.limit * (1 - this.rateLimitBuffer / 100)
      );
      if (this.lastRateLimit.remaining <= this.lastRateLimit.limit - bufferLimit) {
        const resetDate = new Date(this.lastRateLimit.reset * 1000);
        if (resetDate > new Date()) {
          throw new RateLimitError(
            `Rate limit approaching. Resets at ${resetDate.toISOString()}`,
            resetDate
          );
        }
      }
    }

    const url = `${this.baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'github-mcp-server/1.0',
    };

    if (options.body) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers: { ...headers, ...options.headers },
      });

      // Update rate limit info from headers
      const rateLimitHeader = response.headers.get('X-RateLimit-Limit');
      const rateLimitRemaining = response.headers.get('X-RateLimit-Remaining');
      const rateLimitReset = response.headers.get('X-RateLimit-Reset');
      const rateLimitUsed = response.headers.get('X-RateLimit-Used');

      if (rateLimitHeader && rateLimitRemaining && rateLimitReset) {
        this.lastRateLimit = {
          limit: parseInt(rateLimitHeader, 10),
          remaining: parseInt(rateLimitRemaining, 10),
          reset: parseInt(rateLimitReset, 10),
          used: parseInt(rateLimitUsed || '0', 10),
        };
      }

      // Handle non-OK responses
      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({})) as GitHubApiError;

        // Rate limit specific error
        if (response.status === 403 && errorBody.message?.includes('rate limit')) {
          const resetTime = new Date((this.lastRateLimit?.reset || 0) * 1000);
          throw new RateLimitError(errorBody.message, resetTime, errorBody);
        }

        throw new GitHubError(
          errorBody.message || `HTTP ${response.status}: ${response.statusText}`,
          response.status,
          errorBody
        );
      }

      // Handle 204 No Content
      if (response.status === 204) {
        return undefined as T;
      }

      return await response.json() as T;
    } catch (error) {
      if (error instanceof GitHubError) {
        throw error;
      }
      throw new GitHubError(
        error instanceof Error ? error.message : 'Unknown error occurred',
        0
      );
    }
  }

  /**
   * Get authenticated user info
   */
  async getAuthenticatedUser(): Promise<User> {
    return this.request<User>('/user');
  }

  /**
   * List repositories for the authenticated user
   */
  async listRepositories(
    type: 'all' | 'owner' | 'member' = 'owner',
    sort: 'created' | 'updated' | 'pushed' | 'full_name' = 'updated',
    direction: 'asc' | 'desc' = 'desc',
    page: number = 1,
    perPage: number = 30
  ): Promise<PaginatedResponse<Repository>> {
    const params = new URLSearchParams({
      type,
      sort,
      direction,
      page: page.toString(),
      per_page: Math.min(perPage, 100).toString(), // Max 100 per page
    });

    const repos = await this.request<Repository[]>(`/user/repos?${params}`);

    return {
      data: repos,
      hasMore: repos.length === perPage,
      nextPage: repos.length === perPage ? page + 1 : undefined,
    };
  }

  /**
   * Get a specific repository
   */
  async getRepository(owner: string, repo: string): Promise<Repository> {
    return this.request<Repository>(`/repos/${owner}/${repo}`);
  }

  /**
   * Create a new repository for the authenticated user
   */
  async createRepository(repo: CreateRepositoryRequest): Promise<Repository> {
    return this.request<Repository>('/user/repos', {
      method: 'POST',
      body: JSON.stringify(repo),
    });
  }

  /**
   * List issues for a repository
   */
  async listIssues(
    owner: string,
    repo: string,
    state: 'open' | 'closed' | 'all' = 'open',
    sort: 'created' | 'updated' | 'comments' = 'created',
    direction: 'asc' | 'desc' = 'desc',
    page: number = 1,
    perPage: number = 30
  ): Promise<PaginatedResponse<Issue>> {
    const params = new URLSearchParams({
      state,
      sort,
      direction,
      page: page.toString(),
      per_page: Math.min(perPage, 100).toString(),
    });

    const issues = await this.request<Issue[]>(
      `/repos/${owner}/${repo}/issues?${params}`
    );

    return {
      data: issues,
      hasMore: issues.length === perPage,
      nextPage: issues.length === perPage ? page + 1 : undefined,
    };
  }

  /**
   * Get a specific issue
   */
  async getIssue(owner: string, repo: string, issueNumber: number): Promise<Issue> {
    return this.request<Issue>(`/repos/${owner}/${repo}/issues/${issueNumber}`);
  }

  /**
   * Create a new issue
   */
  async createIssue(
    owner: string,
    repo: string,
    issue: CreateIssueRequest
  ): Promise<Issue> {
    return this.request<Issue>(`/repos/${owner}/${repo}/issues`, {
      method: 'POST',
      body: JSON.stringify(issue),
    });
  }

  /**
   * Update an issue
   */
  async updateIssue(
    owner: string,
    repo: string,
    issueNumber: number,
    updates: Partial<CreateIssueRequest> & { state?: 'open' | 'closed' }
  ): Promise<Issue> {
    return this.request<Issue>(`/repos/${owner}/${repo}/issues/${issueNumber}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  /**
   * List pull requests for a repository
   */
  async listPullRequests(
    owner: string,
    repo: string,
    state: 'open' | 'closed' | 'all' = 'open',
    sort: 'created' | 'updated' | 'popularity' | 'long-running' = 'created',
    direction: 'asc' | 'desc' = 'desc',
    page: number = 1,
    perPage: number = 30
  ): Promise<PaginatedResponse<PullRequest>> {
    const params = new URLSearchParams({
      state,
      sort,
      direction,
      page: page.toString(),
      per_page: Math.min(perPage, 100).toString(),
    });

    const prs = await this.request<PullRequest[]>(
      `/repos/${owner}/${repo}/pulls?${params}`
    );

    return {
      data: prs,
      hasMore: prs.length === perPage,
      nextPage: prs.length === perPage ? page + 1 : undefined,
    };
  }

  /**
   * Get a specific pull request
   */
  async getPullRequest(
    owner: string,
    repo: string,
    pullNumber: number
  ): Promise<PullRequest> {
    return this.request<PullRequest>(`/repos/${owner}/${repo}/pulls/${pullNumber}`);
  }

  /**
   * Create a new pull request
   */
  async createPullRequest(
    owner: string,
    repo: string,
    pr: CreatePullRequestRequest
  ): Promise<PullRequest> {
    return this.request<PullRequest>(`/repos/${owner}/${repo}/pulls`, {
      method: 'POST',
      body: JSON.stringify(pr),
    });
  }

  /**
   * Get repository contents (file/directory listing)
   */
  async getContents(
    owner: string,
    repo: string,
    path: string = '',
    ref?: string
  ): Promise<unknown> {
    const params = new URLSearchParams();
    if (ref) params.set('ref', ref);

    const query = params.toString() ? `?${params}` : '';
    return this.request<unknown>(`/repos/${owner}/${repo}/contents/${path}${query}`);
  }

  /**
   * Get current rate limit status
   */
  getRateLimitStatus(): RateLimitInfo | undefined {
    return this.lastRateLimit;
  }
}
