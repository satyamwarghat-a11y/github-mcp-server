# GitHub MCP Server

A production-ready [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server that enables AI assistants to interact with the GitHub API.

## Features

- **Full Type Safety**: Built with TypeScript and Zod validation
- **Rate Limit Handling**: Smart rate limit tracking with configurable buffer
- **Error Handling**: Comprehensive error handling with meaningful messages
- **Pagination Support**: Handle large result sets with pagination
- **Production Patterns**: Environment-based configuration, proper logging

## Tools Provided

### Repository Operations
- `list_repositories` - List repositories for the authenticated user
- `get_repository` - Get details of a specific repository
- `get_contents` - Browse repository files and directories
- `create_repository` - Create a new repository for the authenticated user

### Issue Operations
- `list_issues` - List issues in a repository
- `get_issue` - Get details of a specific issue
- `create_issue` - Create a new issue

### Pull Request Operations
- `list_pull_requests` - List pull requests in a repository
- `get_pull_request` - Get details of a specific pull request

## Resources Provided

- `github://user` - Information about the authenticated user
- `github://rate-limit` - Current API rate limit status

## Installation

```bash
# Clone or navigate to the project
cd github-mcp-server

# Install dependencies
npm install

# Build the TypeScript
npm run build
```

## Configuration

1. Copy the example environment file:
```bash
cp .env.example .env
```

2. Edit `.env` and add your GitHub Personal Access Token:
```bash
GITHUB_TOKEN=your_github_token_here
```

To create a token:
1. Go to https://github.com/settings/tokens
2. Click "Generate new token (classic)"
3. Select scopes: `repo` (for private repos) or `public_repo` (for public only)
4. Generate and copy the token

## Usage with Claude Desktop

Add this to your Claude Desktop configuration (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "github": {
      "command": "node",
      "args": ["/path/to/github-mcp-server/dist/index.js"],
      "env": {
        "GITHUB_TOKEN": "your_github_token_here"
      }
    }
  }
}
```

The configuration file location:
- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

Restart Claude Desktop after adding the configuration.

## Example Usage

Once connected, you can ask Claude to:

- "List my repositories"
- "Show me open issues in owner/repo"
- "Create an issue titled 'Bug in login' in owner/repo"
- "List pull requests in facebook/react"

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GITHUB_TOKEN` | Yes | - | GitHub Personal Access Token |
| `GITHUB_API_URL` | No | `https://api.github.com` | GitHub API base URL (for GitHub Enterprise) |
| `RATE_LIMIT_BUFFER` | No | `10` | Percentage of rate limit to preserve |

## Project Structure

```
github-mcp-server/
├── src/
│   ├── index.ts          # MCP server implementation
│   ├── github-client.ts  # GitHub API client with rate limiting
│   ├── types.ts          # TypeScript type definitions
│   └── config.ts         # Configuration management
├── dist/                 # Compiled JavaScript
├── .env.example          # Example environment file
├── package.json
├── tsconfig.json
└── README.md
```

## API Rate Limits

GitHub API has rate limits:
- **Authenticated**: 5,000 requests per hour
- **Unauthenticated**: 60 requests per hour

This server automatically:
- Tracks rate limit usage from response headers
- Preemptively stops requests when approaching limits
- Reports rate limit status via the `github://rate-limit` resource

## Error Handling

The server handles common GitHub API errors:
- **401 Unauthorized**: Invalid token
- **403 Forbidden**: Rate limit exceeded or insufficient permissions
- **404 Not Found**: Resource doesn't exist
- **422 Validation Failed**: Invalid input data

## Development

```bash
# Run in development mode (watch for changes)
npm run dev

# Type check without emitting
npm run typecheck

# Lint
npm run lint
```

## License

MIT

## Contributing

Contributions welcome! Areas for improvement:
- Additional GitHub API endpoints
- Caching layer for frequently accessed data
- Webhook support for real-time updates
- OAuth flow for user authentication
