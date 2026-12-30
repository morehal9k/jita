package tui

import "strings"

type CommandType int

const (
	CmdSwitchView CommandType = iota
	CmdChatToggle
	CmdRefresh
	CmdQuit
	CmdHelp
	CmdSkinSwitch
	CmdBgSwitch
	CmdUnknown
)

type ParsedCommand struct {
	Type       CommandType
	View       string
	Fullscreen bool
	Raw        string
}

func ParseK9sCommand(raw string) ParsedCommand {
	cmd := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(raw, ":")))
	if cmd == "" {
		return ParsedCommand{Type: CmdUnknown, Raw: raw}
	}

	parts := strings.Fields(cmd)
	name := parts[0]
	arg := ""
	if len(parts) > 1 {
		arg = parts[1]
	}

	switch name {
	case "action", "actions", "focus", "1":
		return ParsedCommand{Type: CmdSwitchView, View: "actionItems"}
	case "jira", "tasks", "issues", "2":
		return ParsedCommand{Type: CmdSwitchView, View: "jira"}
	case "pr", "prs", "github", "reviews", "pulls", "3":
		return ParsedCommand{Type: CmdSwitchView, View: "github"}
	case "git", "repos", "repositories", "worktrees", "4":
		return ParsedCommand{Type: CmdSwitchView, View: "git"}
	case "chat", "gemini", "ai", "5":
		fs := arg == "-f" || arg == "full" || arg == "fullscreen"
		return ParsedCommand{Type: CmdSwitchView, View: "chat", Fullscreen: fs}
	case "full", "fullscreen", "zoom", "z":
		return ParsedCommand{Type: CmdChatToggle, Fullscreen: true}
	case "q", "quit", "exit":
		return ParsedCommand{Type: CmdQuit}
	case "r", "refresh", "reload":
		return ParsedCommand{Type: CmdRefresh}
	case "skin", "theme":
		return ParsedCommand{Type: CmdSkinSwitch, View: arg}
	case "bg", "background":
		return ParsedCommand{Type: CmdBgSwitch, View: arg}
	case "help", "?":
		return ParsedCommand{Type: CmdHelp}
	default:
		return ParsedCommand{Type: CmdUnknown, Raw: raw}
	}
}
