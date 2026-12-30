package tui

import (
	"strings"
	"testing"

	"github.com/morehal9k/jita/internal/types"
	"github.com/rivo/tview"
)

func TestSetShortcutPairColumns(t *testing.T) {
	app := NewApp()
	table := tview.NewTable()

	app.setShortcutPair(table, 0, 0, "1", "Actions")
	app.setShortcutPair(table, 0, 1, "Enter", "Drill Down Detail")

	// Verify Col 0 (key 1), Col 1 (label 1), Col 2 (key 2), Col 3 (label 2)
	k1 := table.GetCell(0, 0)
	l1 := table.GetCell(0, 1)
	k2 := table.GetCell(0, 2)
	l2 := table.GetCell(0, 3)

	if k1 == nil || l1 == nil || k2 == nil || l2 == nil {
		t.Fatal("expected cells in columns 0, 1, 2, 3")
	}

	if !k1.NotSelectable {
		t.Errorf("expected k1 not selectable")
	}
	if !k2.NotSelectable {
		t.Errorf("expected k2 not selectable")
	}
}

func textMatches(c *tview.TableCell, sub string) bool {
	if c == nil {
		return false
	}
	return strings.Contains(c.Text, sub)
}

func TestContextualShortcutsRender(t *testing.T) {
	app := NewApp()

	// 1. Action Items view: should show Drill Down Detail, not Jira/PR/Repos
	app.ActiveView = "actionItems"
	app.renderShortcutMenu()
	c0 := app.ShortcutMenuTable.GetCell(0, 1)
	if !textMatches(c0, "Drill Down Detail") {
		t.Errorf("expected Action Items to show Drill Down Detail, got %v", c0)
	}

	// 2. Jira view: should show Inspect Ticket Details
	app.ActiveView = "jira"
	app.renderShortcutMenu()
	c1 := app.ShortcutMenuTable.GetCell(0, 1)
	if !textMatches(c1, "Inspect Ticket Details") {
		t.Errorf("expected Jira to show Inspect Ticket Details, got %v", c1)
	}

	// 3. GitHub view: should show Inspect PR Details
	app.ActiveView = "github"
	app.renderShortcutMenu()
	c2 := app.ShortcutMenuTable.GetCell(0, 1)
	if !textMatches(c2, "Inspect PR Details") {
		t.Errorf("expected GitHub to show Inspect PR Details, got %v", c2)
	}

	// 4. Git view: should show Inspect Worktree
	app.ActiveView = "git"
	app.renderShortcutMenu()
	c3 := app.ShortcutMenuTable.GetCell(0, 1)
	if !textMatches(c3, "Inspect Worktree") {
		t.Errorf("expected Git to show Inspect Worktree, got %v", c3)
	}

	// 5. Bulk mode: should show Open All (2)
	app.MarkedItems["item-1"] = true
	app.MarkedItems["item-2"] = true
	app.renderShortcutMenu()
	cBulk := app.ShortcutMenuTable.GetCell(0, 1)
	if !textMatches(cBulk, "Open All (2)") {
		t.Errorf("expected Bulk mode to show Open All (2), got %v", cBulk)
	}

	// 6. Chat view: should show Send Prompt
	app.MarkedItems = make(map[string]bool)
	app.ActiveView = "chat"
	app.renderShortcutMenu()
	cChat := app.ShortcutMenuTable.GetCell(0, 1)
	if !textMatches(cChat, "Send Prompt") {
		t.Errorf("expected Chat view to show Send Prompt, got %v", cChat)
	}
}

func TestAsciiLogoBanner(t *testing.T) {
	app := NewApp()

	// Verify HeaderFlex has 3 items: ContextStatusView (32), ShortcutMenuTable (flex 1), LogoView (27)
	if app.HeaderFlex.GetItemCount() != 3 {
		t.Fatalf("expected HeaderFlex to have 3 items, got %d", app.HeaderFlex.GetItemCount())
	}

	if app.LogoView == nil {
		t.Fatal("expected LogoView to be non-nil")
	}

	text := app.LogoView.GetText(false)
	if !strings.Contains(text, "|_ _|") || !strings.Contains(text, "|_   _|") {
		t.Errorf("expected LogoView to contain JITA ASCII art, got %q", text)
	}
}

func TestK9sBodyPaneHeaderTitles(t *testing.T) {
	app := NewApp()

	// Verify exact k9s format: resource(scope)[count]
	title1 := app.formatPaneTitle("pods", "ss-backstage", 2, 2)
	if title1 != " pods(ss-backstage)[2] " {
		t.Errorf("formatPaneTitle = %q; want ' pods(ss-backstage)[2] '", title1)
	}

	// Filtered: resource(scope)[count/total] /filter
	app.ActiveFilter = "ntdbx"
	title2 := app.formatPaneTitle("pods", "ss-backstage", 1, 2)
	if title2 != " pods(ss-backstage)[1/2] /ntdbx " {
		t.Errorf("formatPaneTitle with filter = %q; want ' pods(ss-backstage)[1/2] /ntdbx '", title2)
	}
	app.ActiveFilter = ""

	// Render action table title
	app.ActionItems = []types.ActionItem{{ID: "1", Label: "A"}}
	app.renderActionTable()
	actTitle := app.ActionTable.GetTitle()
	if actTitle != " actions(focus)[1] " {
		t.Errorf("ActionTable title = %q; want ' actions(focus)[1] '", actTitle)
	}
}

func TestPermanentChatInputBox(t *testing.T) {
	app := NewApp()

	// Verify ChatPaneFlex has 3 items: ChatStatusView (1), ChatTextView (flex 1), ChatInputBox (3)
	if app.ChatPaneFlex.GetItemCount() != 3 {
		t.Fatalf("expected ChatPaneFlex to have 3 items, got %d", app.ChatPaneFlex.GetItemCount())
	}

	// Switch to chat: active primitive must be ChatInputField
	app.SwitchView("chat")
	if app.getActivePrimitive() != app.ChatInputField {
		t.Errorf("expected active primitive in chat view to be ChatInputField")
	}
}

func TestGetFilteredActionItems(t *testing.T) {
	app := NewApp()
	app.ActionItems = []types.ActionItem{
		{ID: "1", Label: "JITA-101", Detail: "Collapsible panels", Category: "In Progress"},
		{ID: "2", Label: "jita", Detail: "+staged *unstaged", Category: "Local Worktree"},
		{ID: "3", Label: "morehal9k/jita #2", Detail: "track local repos", Category: "Review Request"},
	}

	// Unfiltered
	app.ActiveFilter = ""
	all := app.getFilteredActionItems()
	if len(all) != 3 {
		t.Errorf("len(all) = %d; want 3", len(all))
	}

	// Filter "jita"
	app.ActiveFilter = "jita"
	filtered := app.getFilteredActionItems()
	if len(filtered) != 3 {
		t.Errorf("len(filtered) = %d; want 3", len(filtered))
	}

	// Filter "panels"
	app.ActiveFilter = "panels"
	filtered2 := app.getFilteredActionItems()
	if len(filtered2) != 1 || filtered2[0].Label != "JITA-101" {
		t.Errorf("expected 1 match JITA-101, got %v", filtered2)
	}
}
