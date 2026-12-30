package gemini

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/morehal9k/jita/internal/types"
)

// Daemon manages a persistent, long-lived background Gemini CLI process via Agent Client Protocol (ACP).
type Daemon struct {
	mu        sync.Mutex
	cmd       *exec.Cmd
	stdin     io.WriteCloser
	scanner   *bufio.Scanner
	sessionID string
	msgID     int64
	running   bool
	modelName string
}

var (
	defaultDaemon *Daemon
	daemonOnce    sync.Once
)

// GetDaemon returns the singleton Gemini daemon instance.
func GetDaemon() *Daemon {
	daemonOnce.Do(func() {
		defaultDaemon = &Daemon{
			modelName: "gemini-3.8-flash",
		}
	})
	return defaultDaemon
}

type acpInitResponse struct {
	ID     int64 `json:"id"`
	Result struct {
		AgentInfo struct {
			Name    string `json:"name"`
			Version string `json:"version"`
		} `json:"agentInfo"`
	} `json:"result"`
}

type acpSessionNewResponse struct {
	ID     int64 `json:"id"`
	Result struct {
		SessionID string `json:"sessionId"`
		Models    struct {
			CurrentModelID string `json:"currentModelId"`
		} `json:"models"`
	} `json:"result"`
}

type acpNotification struct {
	Method string `json:"method"`
	Params struct {
		SessionID string `json:"sessionId"`
		Update    struct {
			SessionUpdate string `json:"sessionUpdate"`
			Content       struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
			Used int64 `json:"used"`
		} `json:"update"`
	} `json:"params"`
	ID     int64 `json:"id"`
	Result struct {
		StopReason string `json:"stopReason"`
		Usage      struct {
			InputTokens   int64 `json:"inputTokens"`
			OutputTokens  int64 `json:"outputTokens"`
			ThoughtTokens int64 `json:"thoughtTokens"`
			TotalTokens   int64 `json:"totalTokens"`
		} `json:"usage"`
	} `json:"result"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

// Start launches the background Gemini ACP process and establishes a persistent JSON-RPC session.
func (d *Daemon) Start(cwd string) error {
	d.mu.Lock()
	defer d.mu.Unlock()

	if d.running && d.cmd != nil && d.cmd.Process != nil {
		return nil
	}

	if cwd == "" {
		cwd, _ = os.Getwd()
	}

	cmd := exec.Command("gemini", "--acp")
	cmd.Dir = cwd
	cmd.Env = sanitizedEnv()

	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return err
	}

	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		_ = stdout.Close()
		return err
	}

	d.cmd = cmd
	d.stdin = stdin
	d.scanner = bufio.NewScanner(stdout)
	d.msgID = 0

	// 1. Send JSON-RPC initialize
	initID := atomic.AddInt64(&d.msgID, 1)
	initReq := fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"method":"initialize","params":{"protocolVersion":1,"capabilities":{},"clientInfo":{"name":"jita","version":"1.0"}}}`+"\n", initID)
	if _, err := d.stdin.Write([]byte(initReq)); err != nil {
		d.stopInternal()
		return err
	}

	if !d.scanner.Scan() {
		d.stopInternal()
		return fmt.Errorf("gemini acp failed to initialize")
	}

	var initResp acpInitResponse
	_ = json.Unmarshal([]byte(d.scanner.Text()), &initResp)

	// 2. Send session/new with mcpServers: [] to keep communication instant
	sessionNewID := atomic.AddInt64(&d.msgID, 1)
	sessionReq := fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"method":"session/new","params":{"cwd":%q,"mcpServers":[]}}`+"\n", sessionNewID, cwd)
	if _, err := d.stdin.Write([]byte(sessionReq)); err != nil {
		d.stopInternal()
		return err
	}

	if !d.scanner.Scan() {
		d.stopInternal()
		return fmt.Errorf("gemini acp failed to create session")
	}

	var sessResp acpSessionNewResponse
	if err := json.Unmarshal([]byte(d.scanner.Text()), &sessResp); err != nil || sessResp.Result.SessionID == "" {
		d.stopInternal()
		return fmt.Errorf("gemini acp invalid session response: %s", d.scanner.Text())
	}

	d.sessionID = sessResp.Result.SessionID
	if sessResp.Result.Models.CurrentModelID != "" {
		d.modelName = sessResp.Result.Models.CurrentModelID
	}
	d.running = true
	return nil
}

// Prompt sends a user prompt through the persistent channel and streams token deltas live.
func (d *Daemon) Prompt(prompt, contextSummary string, onChunk func(accumulated string)) (*types.GeminiResponse, error) {
	if err := d.Start(""); err != nil {
		// Fallback to one-shot execution if ACP fails to launch
		return QueryLocalGeminiOneShot(prompt, "", contextSummary)
	}

	d.mu.Lock()
	defer d.mu.Unlock()

	fullText := prompt
	if strings.TrimSpace(contextSummary) != "" {
		fullText = fmt.Sprintf("You are Jita's embedded AI assistant in the developer dashboard.\nDeveloper Context:\n%s\n\nUser Question:\n%s",
			strings.TrimSpace(contextSummary), prompt)
	}

	reqID := atomic.AddInt64(&d.msgID, 1)
	escapedText, _ := json.Marshal(fullText)
	promptPayload := fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"method":"session/prompt","params":{"sessionId":%q,"prompt":[{"type":"text","text":%s}]}}`+"\n",
		reqID, d.sessionID, string(escapedText))

	if _, err := d.stdin.Write([]byte(promptPayload)); err != nil {
		d.stopInternal()
		return nil, err
	}

	var accumulated strings.Builder
	var stats *types.GeminiModelStats
	t0 := time.Now()

	for d.scanner.Scan() {
		line := strings.TrimSpace(d.scanner.Text())
		if line == "" {
			continue
		}

		var notif acpNotification
		if err := json.Unmarshal([]byte(line), &notif); err != nil {
			continue
		}

		if notif.Error != nil && notif.ID == reqID {
			return nil, fmt.Errorf("gemini acp error: %s", notif.Error.Message)
		}

		// Handle live token stream notifications
		if notif.Method == "session/update" {
			updateType := notif.Params.Update.SessionUpdate
			if updateType == "agent_message_chunk" && notif.Params.Update.Content.Text != "" {
				accumulated.WriteString(notif.Params.Update.Content.Text)
				if onChunk != nil {
					onChunk(accumulated.String())
				}
			}
		}

		// Handle completion response for this prompt
		if notif.ID == reqID {
			durationMs := time.Since(t0).Milliseconds()
			stats = &types.GeminiModelStats{
				ModelName:      d.modelName,
				TotalTokens:    notif.Result.Usage.TotalTokens,
				TotalRequests:  1,
				TotalLatencyMs: durationMs,
			}
			break
		}
	}

	return &types.GeminiResponse{
		SessionID: d.sessionID,
		Response:  strings.TrimSpace(accumulated.String()),
		Stats:     stats,
	}, nil
}

func (d *Daemon) stopInternal() {
	d.running = false
	d.sessionID = ""
	if d.stdin != nil {
		_ = d.stdin.Close()
	}
	if d.cmd != nil && d.cmd.Process != nil {
		_ = d.cmd.Process.Kill()
	}
	d.cmd = nil
}

// Close gracefully terminates the background Gemini daemon.
func (d *Daemon) Close() {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.stopInternal()
}
