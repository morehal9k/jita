package gemini

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"strings"

	"github.com/morehal9k/jita/internal/types"
)

type streamLine struct {
	Type      string          `json:"type"`
	SessionID string          `json:"session_id"`
	Model     string          `json:"model"`
	Role      string          `json:"role"`
	Content   string          `json:"content"`
	Delta     bool            `json:"delta"`
	Status    string          `json:"status"`
	Stats     json.RawMessage `json:"stats"`
}

type rawStatsPayload struct {
	TotalTokens int64 `json:"total_tokens"`
	DurationMs  int64 `json:"duration_ms"`
	ToolCalls   int   `json:"tool_calls"`
}

// CheckAvailability verifies if local Gemini CLI is on PATH.
func CheckAvailability() (bool, string) {
	out, err := exec.Command("gemini", "--version").Output()
	if err != nil {
		return false, ""
	}
	return true, strings.TrimSpace(string(out))
}

// StreamLocalGemini streams prompt responses from the persistent local Gemini daemon via ACP.
func StreamLocalGemini(prompt string, sessionID string, contextSummary string, onChunk func(accumulated string)) (*types.GeminiResponse, error) {
	return GetDaemon().Prompt(prompt, contextSummary, onChunk)
}

// QueryLocalGemini invokes local Gemini via the persistent daemon.
func QueryLocalGemini(prompt string, sessionID string, contextSummary string) (*types.GeminiResponse, error) {
	return StreamLocalGemini(prompt, sessionID, contextSummary, nil)
}

// QueryLocalGeminiOneShot executes a one-shot fallback query if daemon mode is unavailable.
func QueryLocalGeminiOneShot(prompt string, sessionID string, contextSummary string) (*types.GeminiResponse, error) {
	fullPrompt := prompt
	if strings.TrimSpace(contextSummary) != "" {
		fullPrompt = fmt.Sprintf("You are Jita's embedded AI assistant in the developer dashboard.\nDeveloper Context:\n%s\n\nUser Question:\n%s",
			strings.TrimSpace(contextSummary), prompt)
	}

	args := []string{
		"-p", fullPrompt,
		"--output-format", "stream-json",
		"--approval-mode", "yolo",
		"--model", "auto",
	}

	if sessionID != "" {
		args = append(args, "--resume", sessionID)
	}

	cmd := exec.Command("gemini", args...)
	cmd.Env = sanitizedEnv()

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}

	var stderrBuf bytes.Buffer
	cmd.Stderr = &stderrBuf

	if err := cmd.Start(); err != nil {
		return nil, err
	}

	scanner := bufio.NewScanner(stdout)
	var accumulated strings.Builder
	var lastSessionID = sessionID
	var finalModel = "auto"
	var stats *types.GeminiModelStats

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || !strings.HasPrefix(line, "{") {
			continue
		}

		var chunk streamLine
		if err := json.Unmarshal([]byte(line), &chunk); err != nil {
			continue
		}

		switch chunk.Type {
		case "init":
			if chunk.SessionID != "" {
				lastSessionID = chunk.SessionID
			}
			if chunk.Model != "" {
				finalModel = chunk.Model
			}
		case "message":
			if chunk.Role == "assistant" && chunk.Content != "" {
				accumulated.WriteString(chunk.Content)
			}
		case "result":
			if len(chunk.Stats) > 0 {
				var rawP rawStatsPayload
				if err := json.Unmarshal(chunk.Stats, &rawP); err == nil {
					stats = &types.GeminiModelStats{
						ModelName:      finalModel,
						TotalTokens:    rawP.TotalTokens,
						TotalRequests:  1,
						TotalLatencyMs: rawP.DurationMs,
						TotalTools:     rawP.ToolCalls,
					}
				}
			}
		}
	}

	_ = cmd.Wait()

	responseStr := accumulated.String()
	if responseStr == "" {
		responseStr = stderrBuf.String()
	}

	return &types.GeminiResponse{
		SessionID: lastSessionID,
		Response:  strings.TrimSpace(responseStr),
		Stats:     stats,
	}, nil
}

func sanitizedEnv() []string {
	var clean []string
	for _, env := range os.Environ() {
		key := strings.SplitN(env, "=", 2)[0]
		// Strip GEMINI_CLI* to prevent nested interactive CLI warning
		if strings.HasPrefix(key, "GEMINI_CLI") {
			continue
		}
		clean = append(clean, env)
	}
	return clean
}

// FormatTokenCount formats token counts (e.g., 12.4k).
func FormatTokenCount(tokens int64) string {
	if tokens < 1000 {
		return fmt.Sprintf("%d", tokens)
	}
	return fmt.Sprintf("%.1fk", float64(tokens)/1000.0)
}
