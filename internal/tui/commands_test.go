package tui

import (
	"testing"
)

func TestParseK9sCommand(t *testing.T) {
	cases := []struct {
		input    string
		expected CommandType
		view     string
		full     bool
	}{
		{":action", CmdSwitchView, "actionItems", false},
		{":1", CmdSwitchView, "actionItems", false},
		{":jira", CmdSwitchView, "jira", false},
		{":tasks", CmdSwitchView, "jira", false},
		{":2", CmdSwitchView, "jira", false},
		{":pr", CmdSwitchView, "github", false},
		{":3", CmdSwitchView, "github", false},
		{":git", CmdSwitchView, "git", false},
		{":repos", CmdSwitchView, "git", false},
		{":4", CmdSwitchView, "git", false},
		{":chat", CmdSwitchView, "chat", false},
		{":chat -f", CmdSwitchView, "chat", true},
		{":chat full", CmdSwitchView, "chat", true},
		{":full", CmdChatToggle, "", true},
		{":zoom", CmdChatToggle, "", true},
		{":r", CmdRefresh, "", false},
		{":skin dracula", CmdSkinSwitch, "dracula", false},
		{":q", CmdQuit, "", false},
		{":help", CmdHelp, "", false},
	}

	for _, c := range cases {
		got := ParseK9sCommand(c.input)
		if got.Type != c.expected {
			t.Errorf("ParseK9sCommand(%q).Type = %v; want %v", c.input, got.Type, c.expected)
		}
		if got.View != c.view {
			t.Errorf("ParseK9sCommand(%q).View = %q; want %q", c.input, got.View, c.view)
		}
		if got.Fullscreen != c.full {
			t.Errorf("ParseK9sCommand(%q).Fullscreen = %v; want %v", c.input, got.Fullscreen, c.full)
		}
	}
}
