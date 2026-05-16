/**
 * TypeScript types for GitHub API responses
 * Based on GitHub REST API v3
 */

// Repository types
export interface Repository {
  id: number;
  name: string;
  full_name: string;
  owner: User;
  private: boolean;
  html_url: string;
  description: string | null;
  fork: boolean;
  url: string;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  homepage: string | null;
  size: number;
  stargazers_count: number;
  watchers_count: number;
  language: string | null;
  forks_count: number;
  open_issues_count: number;
  default_branch: string;
}

export interface User {
  login: string;
  id: number;
  avatar_url: string;
  html_url: string;
  type: string;
}

// Issue types
export interface Issue {
  id: number;
  number: number;
  title: string;
  state: 'open' | 'closed';
  locked: boolean;
  user: User;
  labels: Label[];
  assignees: User[];
  milestone: Milestone | null;
  comments: number;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  body: string | null;
  html_url: string;
}

export interface Label {
  id: number;
  name: string;
  description: string | null;
  color: string;
}

export interface Milestone {
  id: number;
  number: number;
  title: string;
  description: string | null;
  state: 'open' | 'closed';
  due_on: string | null;
}

// Pull Request types
export interface PullRequest {
  id: number;
  number: number;
  state: 'open' | 'closed';
  locked: boolean;
  title: string;
  user: User;
  body: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  merged_at: string | null;
  merge_commit_sha: string | null;
  assignees: User[];
  requested_reviewers: User[];
  labels: Label[];
  draft: boolean;
  head: BranchRef;
  base: BranchRef;
  html_url: string;
}

export interface BranchRef {
  label: string;
  ref: string;
  sha: string;
  user: User;
  repo: Repository;
}

// API Error type
export interface GitHubApiError {
  message: string;
  documentation_url?: string;
  errors?: Array<{
    resource: string;
    field: string;
    code: string;
    message?: string;
  }>;
}

// Rate limit info
export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number; // Unix timestamp
  used: number;
}

// Pagination
export interface PaginatedResponse<T> {
  data: T[];
  hasMore: boolean;
  nextPage?: number;
  totalCount?: number;
}

// Create issue request body
export interface CreateIssueRequest {
  title: string;
  body?: string;
  labels?: string[];
  assignees?: string[];
  milestone?: number;
}

// Create pull request request body
export interface CreatePullRequestRequest {
  title: string;
  body?: string;
  head: string;
  base: string;
  draft?: boolean;
  maintainer_can_modify?: boolean;
}

// Create repository request body
export interface CreateRepositoryRequest {
  name: string;
  description?: string;
  private?: boolean;
  auto_init?: boolean;
  gitignore_template?: string;
  license_template?: string;
}
