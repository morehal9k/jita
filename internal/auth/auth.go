package auth

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// JiraCredentials holds host, email/username, and API token for Jira.
type JiraCredentials struct {
	Host     string
	Username string
	Token    string
}

// GitHubAuth holds token and resolved username for GitHub.
type GitHubAuth struct {
	Token    string
	Username string
}

// ResolveJiraCredentials checks env vars, ~/.gemini/secrets.env, and ~/.gemini/config/mcp_config.json.
func ResolveJiraCredentials() (*JiraCredentials, error) {
	// 1. Check environment variables
	host := getFirstEnv("JIRA_HOST", "JIRA_URL", "ATLASSIAN_HOST")
	user := getFirstEnv("JIRA_EMAIL", "JIRA_USERNAME", "ATLASSIAN_EMAIL", "JIRA_USER")
	token := getFirstEnv("JIRA_API_TOKEN", "JIRA_TOKEN", "ATLASSIAN_API_TOKEN")

	homeDir, _ := os.UserHomeDir()

	// 2. Check ~/.gemini/secrets.env and ./.env
	if homeDir != "" {
		secMap := parseEnvFile(filepath.Join(homeDir, ".gemini", "secrets.env"))
		if host == "" {
			host = secMap["JIRA_HOST"]
			if host == "" {
				host = secMap["JIRA_URL"]
			}
		}
		if user == "" {
			user = secMap["JIRA_EMAIL"]
			if user == "" {
				user = secMap["JIRA_USERNAME"]
			}
		}
		if token == "" {
			token = secMap["JIRA_API_TOKEN"]
			if token == "" {
				token = secMap["JIRA_TOKEN"]
			}
		}
	}

	// 3. Fall back to MCP config in ~/.gemini/config/mcp_config.json
	if homeDir != "" && (host == "" || user == "" || token == "") {
		mcpPath := filepath.Join(homeDir, ".gemini", "config", "mcp_config.json")
		mcpHost, mcpUser, mcpToken := parseMcpConfigFile(mcpPath)
		if host == "" {
			host = mcpHost
		}
		if user == "" {
			user = mcpUser
		}
		if token == "" {
			token = mcpToken
		}
	}

	if host != "" && user != "" && token != "" {
		return &JiraCredentials{
			Host:     sanitizeHost(host),
			Username: user,
			Token:    token,
		}, nil
	}

	return nil, nil
}

func parseEnvFile(filePath string) map[string]string {
	result := make(map[string]string)
	data, err := os.ReadFile(filePath)
	if err != nil {
		return result
	}

	lines := strings.Split(string(data), "\n")
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "export ") {
			line = strings.TrimPrefix(line, "export ")
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) == 2 {
			k := strings.TrimSpace(parts[0])
			v := strings.TrimSpace(parts[1])
			if (strings.HasPrefix(v, "\"") && strings.HasSuffix(v, "\"")) ||
				(strings.HasPrefix(v, "'") && strings.HasSuffix(v, "'")) {
				v = v[1 : len(v)-1]
			}
			result[k] = v
		}
	}
	return result
}

// ResolveGitHubAuth checks environment variables, then falls back to `gh auth token`.
func ResolveGitHubAuth() (*GitHubAuth, error) {
	token := getFirstEnv("GITHUB_TOKEN", "GH_TOKEN", "GITHUB_PERSONAL_ACCESS_TOKEN")

	if token == "" {
		out, err := exec.Command("gh", "auth", "token").Output()
		if err == nil {
			token = strings.TrimSpace(string(out))
		}
	}

	if token == "" {
		return nil, nil
	}

	// Resolve active GitHub username
	username := ""
	out, err := exec.Command("gh", "api", "user", "-q", ".login").Output()
	if err == nil {
		username = strings.TrimSpace(string(out))
	}
	if username == "" {
		username = os.Getenv("USER")
	}

	return &GitHubAuth{
		Token:    token,
		Username: username,
	}, nil
}

// ResolveGitUser resolves the local developer's git email and name.
func ResolveGitUser() (email string, name string) {
	if out, err := exec.Command("git", "config", "user.email").Output(); err == nil {
		email = strings.TrimSpace(string(out))
	}
	if out, err := exec.Command("git", "config", "user.name").Output(); err == nil {
		name = strings.TrimSpace(string(out))
	}
	return
}

func getFirstEnv(keys ...string) string {
	for _, k := range keys {
		if val := strings.TrimSpace(os.Getenv(k)); val != "" {
			return val
		}
	}
	return ""
}

func sanitizeHost(raw string) string {
	raw = strings.TrimSpace(raw)
	if !strings.HasPrefix(raw, "http://") && !strings.HasPrefix(raw, "https://") {
		raw = "https://" + raw
	}
	return strings.TrimRight(raw, "/")
}

type mcpFile struct {
	McpServers map[string]struct {
		Env map[string]string `json:"env"`
	} `json:"mcpServers"`
}

func parseMcpConfigFile(filePath string) (host, user, token string) {
	data, err := os.ReadFile(filePath)
	if err != nil {
		return "", "", ""
	}

	var mcp mcpFile
	if err := json.Unmarshal(data, &mcp); err != nil {
		return "", "", ""
	}

	for key, server := range mcp.McpServers {
		k := strings.ToLower(key)
		if strings.Contains(k, "jira") || strings.Contains(k, "atlassian") {
			h := server.Env["JIRA_HOST"]
			if h == "" {
				h = server.Env["JIRA_URL"]
			}
			u := server.Env["JIRA_EMAIL"]
			if u == "" {
				u = server.Env["JIRA_USERNAME"]
			}
			t := server.Env["JIRA_API_TOKEN"]
			if t == "" {
				t = server.Env["JIRA_TOKEN"]
			}

			return h, u, t
		}
	}

	return "", "", ""
}
