package auth

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSanitizeHost(t *testing.T) {
	cases := []struct {
		input    string
		expected string
	}{
		{"my-company.atlassian.net", "https://my-company.atlassian.net"},
		{"https://my-company.atlassian.net/", "https://my-company.atlassian.net"},
		{"http://localhost:8080/", "http://localhost:8080"},
	}

	for _, c := range cases {
		got := sanitizeHost(c.input)
		if got != c.expected {
			t.Errorf("sanitizeHost(%q) = %q; want %q", c.input, got, c.expected)
		}
	}
}

func TestParseMcpConfigFile(t *testing.T) {
	tempDir := t.TempDir()
	mcpPath := filepath.Join(tempDir, "mcp_config.json")

	content := `{
		"mcpServers": {
			"atlassian": {
				"command": "npx",
				"args": ["-y", "@atlassian/mcp"],
				"env": {
					"JIRA_HOST": "https://test.atlassian.net",
					"JIRA_EMAIL": "test@example.com",
					"JIRA_API_TOKEN": "secret-token"
				}
			}
		}
	}`

	if err := os.WriteFile(mcpPath, []byte(content), 0600); err != nil {
		t.Fatalf("failed to write temp file: %v", err)
	}

	host, user, token := parseMcpConfigFile(mcpPath)
	if host != "https://test.atlassian.net" {
		t.Errorf("host = %q; want https://test.atlassian.net", host)
	}
	if user != "test@example.com" {
		t.Errorf("user = %q; want test@example.com", user)
	}
	if token != "secret-token" {
		t.Errorf("token = %q; want secret-token", token)
	}
}
