package tui

import (
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/gdamore/tcell/v2"
	"github.com/morehal9k/jita/internal/auth"
	"github.com/morehal9k/jita/internal/gemini"
	"github.com/morehal9k/jita/internal/git"
	"github.com/morehal9k/jita/internal/github"
	"github.com/morehal9k/jita/internal/jira"
	"github.com/morehal9k/jita/internal/theme"
	"github.com/morehal9k/jita/internal/types"
	"github.com/rivo/tview"
)

// App manages the k9s-style terminal user interface.
type App struct {
	TviewApp   *tview.Application
	Pages      *tview.Pages
	RootFlex   *tview.Flex
	HeaderFlex *tview.Flex

	// Active k9s theme / skin
	Skin *theme.SkinColors

	// Top row views (k9s style)
	ContextStatusView *tview.TextView
	ShortcutMenuTable *tview.Table
	LogoView          *tview.TextView

	// Hidden / collapsible prompt box directly ABOVE main body pane (k9s style)
	PromptFrame *tview.Flex
	PromptInput *tview.InputField

	// Tables
	ActionTable *tview.Table
	JiraTable   *tview.Table
	GitHubTable *tview.Table
	GitTable    *tview.Table

	// Detail view (drill-down hierarchy)
	DetailTextView *tview.TextView
	DetailItem     *types.ActionItem
	DetailRawItem  interface{} // JiraIssue | GitHubPullRequest | LocalRepoStatus

	// Dedicated :chat pane components
	ChatPaneFlex   *tview.Flex
	ChatTextView   *tview.TextView
	ChatStatusView *tview.TextView
	ChatInputField *tview.InputField
	ChatInputBox   *tview.Flex

	// State
	mu                 sync.RWMutex
	ActiveView         string // "actionItems", "jira", "github", "git", "chat", "detail"
	PreviousView       string
	ActiveFilter       string
	ToastMessage       string
	LastRefreshedAt    string
	IsRefreshing       bool
	ShowActivityDetail bool
	PromptMode         string // "", ":", "/", "chat"
	BgMode             string // "transparent", "native", "black", "light"
	MarkedItems        map[string]bool // multi-select marks via Tab

	// Data
	JiraData      *types.JiraOverview
	GitHubData    *types.GitHubOverview
	GitData       *types.GitOverview
	ActionItems   []types.ActionItem
	ChatMessages  []types.ChatMessage
	ChatSessionID string
	LatestStats   *types.GeminiModelStats
}

// NewApp initializes all components and layouts.
func NewApp() *App {
	tApp := tview.NewApplication()
	tApp.EnableMouse(false) // Disable mouse capture so terminal emulator (iTerm, Alacritty, Kitty) can select and copy text natively
	userCfg := theme.LoadUserConfig()
	currentSkin := theme.LoadSkin(userCfg.SkinName, userCfg.BgMode)

	// Set initial tview global styles
	tview.Styles.PrimitiveBackgroundColor = currentSkin.Bg
	tview.Styles.BorderColor = currentSkin.Border
	tview.Styles.TitleColor = currentSkin.Border
	tview.Styles.PrimaryTextColor = currentSkin.Fg
	tview.Styles.ContrastBackgroundColor = currentSkin.CursorBg

	app := &App{
		TviewApp:          tApp,
		Pages:             tview.NewPages(),
		RootFlex:          tview.NewFlex().SetDirection(tview.FlexRow),
		HeaderFlex:        tview.NewFlex().SetDirection(tview.FlexColumn),
		Skin:              currentSkin,
		BgMode:            userCfg.BgMode,
		ContextStatusView: tview.NewTextView().SetDynamicColors(true),
		ShortcutMenuTable: tview.NewTable().SetSelectable(false, false),
		LogoView:          tview.NewTextView().SetDynamicColors(true),
		PromptFrame:       tview.NewFlex().SetDirection(tview.FlexRow),
		PromptInput:       tview.NewInputField(),

		ActionTable:    createSelectableTable(currentSkin),
		JiraTable:      createSelectableTable(currentSkin),
		GitHubTable:    createSelectableTable(currentSkin),
		GitTable:       createSelectableTable(currentSkin),
		DetailTextView: tview.NewTextView().SetDynamicColors(true).SetScrollable(true),

		ChatPaneFlex:   tview.NewFlex().SetDirection(tview.FlexRow),
		ChatTextView:   tview.NewTextView().SetDynamicColors(true).SetScrollable(true),
		ChatStatusView: tview.NewTextView().SetDynamicColors(true),
		ChatInputField: tview.NewInputField(),
		ChatInputBox:   tview.NewFlex().SetDirection(tview.FlexRow),

		ActiveView:   "actionItems",
		PreviousView: "actionItems",
		MarkedItems:  make(map[string]bool),
		ChatMessages: []types.ChatMessage{
			{
				Role:      "assistant",
				Content:   "Hi! I am your local Gemini assistant. Type your question in the prompt box below and press [::b]Enter[::-] to send.",
				Timestamp: time.Now().Format("15:04"),
			},
		},
	}

	app.initHeader()
	app.initPromptBox()
	app.initDetailView()
	app.initChatPane()
	app.initPages()
	app.buildLayout()
	app.setupKeybindings()

	return app
}

func createSelectableTable(skin *theme.SkinColors) *tview.Table {
	table := tview.NewTable().
		SetSelectable(true, false).
		SetFixed(1, 0)
	table.SetSelectedStyle(tcell.StyleDefault.Background(skin.CursorBg).Foreground(skin.CursorFg).Bold(true))
	table.SetBorder(true).SetBorderColor(skin.Border)
	table.SetTitleAlign(tview.AlignCenter)
	table.SetBackgroundColor(skin.Bg)
	return table
}

var colGray = tcell.GetColor("#777777")

// ApplySkin applies a new skin across all components live in real-time.
func (a *App) ApplySkin(skin *theme.SkinColors) {
	if skin == nil {
		return
	}
	a.mu.Lock()
	a.Skin = skin
	a.BgMode = skin.BgMode
	a.mu.Unlock()

	// Update tview global styles
	tview.Styles.PrimitiveBackgroundColor = skin.Bg
	tview.Styles.BorderColor = skin.Border
	tview.Styles.TitleColor = skin.Border
	tview.Styles.PrimaryTextColor = skin.Fg
	tview.Styles.ContrastBackgroundColor = skin.CursorBg

	cursorStyle := tcell.StyleDefault.Background(skin.CursorBg).Foreground(skin.CursorFg).Bold(true)

	a.RootFlex.SetBackgroundColor(skin.Bg)
	a.HeaderFlex.SetBackgroundColor(skin.Bg)

	a.ContextStatusView.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	a.ShortcutMenuTable.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)

	a.ActionTable.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	a.ActionTable.SetSelectedStyle(cursorStyle)

	a.JiraTable.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	a.JiraTable.SetSelectedStyle(cursorStyle)

	a.GitHubTable.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	a.GitHubTable.SetSelectedStyle(cursorStyle)

	a.GitTable.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	a.GitTable.SetSelectedStyle(cursorStyle)

	a.DetailTextView.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	a.ChatPaneFlex.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	a.ChatTextView.SetBackgroundColor(skin.Bg)
	a.ChatStatusView.SetBackgroundColor(skin.Bg)

	if a.ChatInputField != nil {
		a.ChatInputField.SetLabelColor(skin.Key).
			SetFieldTextColor(skin.Fg).
			SetFieldBackgroundColor(skin.Bg)
	}
	if a.ChatInputBox != nil {
		a.ChatInputBox.SetBorderColor(skin.Key)
	}

	if a.LogoView != nil {
		a.LogoView.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Border)
	}

	a.PromptInput.SetFieldBackgroundColor(skin.Bg).SetFieldTextColor(skin.Fg)
	a.PromptFrame.SetBackgroundColor(skin.Bg).SetBorderColor(skin.Suggest)

	a.renderContextStatus()
	a.renderShortcutMenu()
	a.renderActiveTable()
	a.renderChat()
	a.renderLogo()

	// Persist user preference to ~/.config/jita/config.json
	_ = theme.SaveUserConfig(theme.UserConfig{
		SkinName: skin.Name,
		BgMode:   skin.BgMode,
	})
}

func (a *App) initHeader() {
	// 1. Top Left: Context & Status Column (width: 32)
	a.ContextStatusView.SetBorder(true).
		SetTitle(" Context ").
		SetBorderColor(a.Skin.Border)

	// 2. Top Middle: Tabular Column-Aligned Shortcuts Menu (flex: 1)
	a.ShortcutMenuTable.SetBorder(true).
		SetTitle(" Menu ").
		SetBorderColor(a.Skin.Border)

	// 3. Top Right: ASCII Jita Logo (width: 27)
	a.LogoView.SetBorder(true).
		SetTitle(" Jita ").
		SetBorderColor(a.Skin.Border)
	a.renderLogo()

	a.HeaderFlex.
		AddItem(a.ContextStatusView, 32, 0, false).
		AddItem(a.ShortcutMenuTable, 0, 1, false).
		AddItem(a.LogoView, 27, 0, false)
}

func (a *App) renderLogo() {
	if a.LogoView == nil {
		return
	}
	logoText := fmt.Sprintf(`[%s:b]   _  ___  _____   _   
  | ||_ _||_   _| /_\  
 _| | | |   | |  / _ \ 
|___/|___|  |_| /_/ \_\[white:-:-]`, a.Skin.Logo)
	a.LogoView.SetText(logoText)
}

func (a *App) initPromptBox() {
	a.PromptInput.SetFieldBackgroundColor(a.Skin.Bg).
		SetFieldTextColor(a.Skin.Fg)

	a.PromptFrame.SetBorder(true).
		SetBorderColor(a.Skin.Suggest)
	a.PromptFrame.AddItem(a.PromptInput, 1, 0, true)

	// Live filtering as user types in real-time
	a.PromptInput.SetChangedFunc(func(text string) {
		if a.PromptMode == "/" {
			a.ActiveFilter = strings.TrimSpace(text)
			a.renderActiveTable()
		}
	})

	a.PromptInput.SetDoneFunc(func(key tcell.Key) {
		mode := a.PromptMode
		text := strings.TrimSpace(a.PromptInput.GetText())

		// Hide prompt box cleanly via ResizeItem(0, 0) - NEVER clear RootFlex
		a.PromptMode = ""
		a.RootFlex.ResizeItem(a.PromptFrame, 0, 0)
		a.TviewApp.SetFocus(a.getActivePrimitive())

		if key == tcell.KeyEnter {
			if mode == ":" {
				a.executeCommand(text)
			} else if mode == "/" {
				a.ActiveFilter = text
				a.renderActiveTable()
				if a.ActiveFilter != "" {
					a.SetToast(fmt.Sprintf("Filter: %s", a.ActiveFilter))
				} else {
					a.SetToast("Filter cleared")
				}
			}
		} else if key == tcell.KeyEscape {
			if mode == "/" {
				a.ActiveFilter = ""
				a.renderActiveTable()
				a.SetToast("Filter cleared")
			}
		}
	})
}

func (a *App) openPrompt(mode string) {
	a.PromptMode = mode
	switch mode {
	case ":":
		a.PromptFrame.SetTitle(" Command [Enter: run, Esc: cancel] ").SetBorderColor(a.Skin.Border)
		a.PromptInput.SetLabel(" : ").SetLabelColor(a.Skin.Border).SetText("")
	case "/":
		a.PromptFrame.SetTitle(" Filter [Type to filter live, Enter: apply, Esc: clear] ").SetBorderColor(a.Skin.Suggest)
		a.PromptInput.SetLabel(" / ").SetLabelColor(a.Skin.Suggest).SetText(a.ActiveFilter)
	}

	// Reveal prompt frame above main body with height 3
	a.RootFlex.ResizeItem(a.PromptFrame, 3, 0)
	a.TviewApp.SetFocus(a.PromptInput)
}

func (a *App) initDetailView() {
	a.DetailTextView.SetBorder(true).
		SetTitleAlign(tview.AlignCenter).
		SetBorderColor(a.Skin.Border)
}

func (a *App) initChatPane() {
	a.ChatStatusView.SetDynamicColors(true)

	a.ChatInputField.SetLabel(" > ").
		SetLabelColor(a.Skin.Key).
		SetFieldTextColor(a.Skin.Fg).
		SetFieldBackgroundColor(a.Skin.Bg)

	a.ChatInputField.SetDoneFunc(func(key tcell.Key) {
		if key == tcell.KeyEnter {
			text := strings.TrimSpace(a.ChatInputField.GetText())
			if text != "" {
				a.ChatInputField.SetText("")
				go a.sendChatPrompt(text)
			}
		} else if key == tcell.KeyEscape {
			// Shift focus to ChatTextView so user can scroll conversation or copy
			a.TviewApp.SetFocus(a.ChatTextView)
		}
	})

	a.ChatInputBox.Clear()
	a.ChatInputBox.AddItem(a.ChatInputField, 1, 0, true)
	a.ChatInputBox.SetBorder(true).
		SetTitle(" Prompt [Enter: send, Esc: scroll chat] ").
		SetBorderColor(a.Skin.Key)

	a.ChatPaneFlex.Clear().
		AddItem(a.ChatStatusView, 1, 0, false).
		AddItem(a.ChatTextView, 0, 1, false).
		AddItem(a.ChatInputBox, 3, 0, true)

	a.ChatPaneFlex.SetBorder(true).
		SetTitle(" chat(local-gemini)[gemini-3.1-flash-lite] ").
		SetTitleAlign(tview.AlignCenter).
		SetBorderColor(a.Skin.Border)
}

func (a *App) initPages() {
	a.Pages.AddPage("actionItems", a.ActionTable, true, true)
	a.Pages.AddPage("jira", a.JiraTable, true, false)
	a.Pages.AddPage("github", a.GitHubTable, true, false)
	a.Pages.AddPage("git", a.GitTable, true, false)
	a.Pages.AddPage("chat", a.ChatPaneFlex, true, false)
	a.Pages.AddPage("detail", a.DetailTextView, true, false)
}

func (a *App) buildLayout() {
	// RootFlex is built ONCE. PromptFrame is resized between 0 (hidden) and 3 (visible)
	a.RootFlex.Clear().
		AddItem(a.HeaderFlex, 6, 0, false).
		AddItem(a.PromptFrame, 0, 0, false).
		AddItem(a.Pages, 0, 1, true)
}

func (a *App) setupKeybindings() {
	a.TviewApp.SetInputCapture(func(event *tcell.EventKey) *tcell.EventKey {
		// When focused in PromptInput or ChatInputField, let input consume keystrokes
		focused := a.TviewApp.GetFocus()
		if focused == a.PromptInput || focused == a.ChatInputField {
			return event
		}

		// When modal is active, let modal handle keys
		if a.Pages.HasPage("modal") {
			if event.Key() == tcell.KeyEscape {
				a.closeHelpThemeModal()
				return nil
			}
			return event
		}

		// Detail View Keybindings
		if a.ActiveView == "detail" {
			if event.Key() == tcell.KeyEscape || event.Rune() == 'q' {
				a.closeDetailView()
				return nil
			}
			if event.Rune() == 'o' || event.Key() == tcell.KeyEnter {
				a.openDetailTarget()
				return nil
			}
			if event.Rune() == 'c' {
				a.copyDetailTarget()
				return nil
			}
			return event
		}

		// Multi-Item Toggle with Tab on table rows (k9s style)
		if event.Key() == tcell.KeyTab {
			if a.toggleMarkCurrentRow() {
				return nil
			}
		}

		// Vim & k9s Navigation Hotkeys:
		switch event.Rune() {
		case '?':
			a.openHelpThemeModal()
			return nil
		case ':':
			a.openPrompt(":")
			return nil
		case '/':
			a.openPrompt("/")
			return nil
		case '1':
			a.SwitchView("actionItems")
			return nil
		case '2':
			a.SwitchView("jira")
			return nil
		case '3':
			a.SwitchView("github")
			return nil
		case '4':
			a.SwitchView("git")
			return nil
		case '5':
			a.SwitchView("chat")
			return nil
		case 'i', 'I':
			if a.ActiveView == "chat" {
				a.TviewApp.SetFocus(a.ChatInputField)
				return nil
			}
		case 'a', 'A':
			if a.ActiveView == "chat" {
				a.ShowActivityDetail = !a.ShowActivityDetail
				a.renderChat()
				if a.ShowActivityDetail {
					a.SetToast("Agent activity expanded")
				} else {
					a.SetToast("Agent activity collapsed")
				}
				return nil
			}
		case 'r':
			go a.RefreshData()
			return nil
		case 'c':
			if a.ActiveView == "chat" {
				a.copyLatestChatResponse()
				return nil
			}
			if len(a.MarkedItems) > 1 {
				a.copyBulkItems()
			} else {
				a.copyCurrentItem()
			}
			return nil
		case 'o':
			// Direct open in external tool without drilling down
			a.openExternalDirect()
			return nil
		case 'h':
			a.openHelpThemeModal()
			return nil
		case 'l':
			a.cycleTab(1)
			return nil
		case 'q':
			a.TviewApp.Stop()
			return nil
		}

		switch event.Key() {
		case tcell.KeyBacktab:
			a.cycleTab(-1)
			return nil
		case tcell.KeyEscape:
			if len(a.MarkedItems) > 0 {
				a.MarkedItems = make(map[string]bool)
				a.renderActiveTable()
				a.renderShortcutMenu()
				a.SetToast("Deselected all items")
				return nil
			}
			if a.ActiveFilter != "" {
				a.ActiveFilter = ""
				a.renderActiveTable()
				a.SetToast("Filter cleared")
				return nil
			}
			if a.ActiveView == "chat" {
				a.SwitchView("actionItems")
				return nil
			}
		case tcell.KeyEnter:
			if a.ActiveView == "chat" {
				a.TviewApp.SetFocus(a.ChatInputField)
				return nil
			}
			if len(a.MarkedItems) > 1 {
				a.openBulkItems()
				return nil
			}
			// Single item: Drill down into Resource Detail View (hierarchy navigation)
			a.drillDownCurrentItem()
			return nil
		}

		return event
	})
}

func (a *App) cycleTab(delta int) {
	views := []string{"actionItems", "jira", "github", "git", "chat"}
	idx := 0
	for i, v := range views {
		if v == a.ActiveView {
			idx = i
			break
		}
	}
	next := (idx + delta + len(views)) % len(views)
	a.SwitchView(views[next])
}

// SwitchView switches the active page and updates headers and shortcuts.
func (a *App) SwitchView(view string) {
	a.mu.Lock()
	a.PreviousView = a.ActiveView
	a.ActiveView = view
	a.mu.Unlock()

	a.Pages.SwitchToPage(view)
	a.renderContextStatus()
	a.renderShortcutMenu()
	a.renderActiveTable()

	a.TviewApp.SetFocus(a.getActivePrimitive())
}

func (a *App) getActivePrimitive() tview.Primitive {
	switch a.ActiveView {
	case "actionItems":
		return a.ActionTable
	case "jira":
		return a.JiraTable
	case "github":
		return a.GitHubTable
	case "git":
		return a.GitTable
	case "chat":
		return a.ChatInputField
	case "detail":
		return a.DetailTextView
	default:
		return a.ActionTable
	}
}

func (a *App) executeCommand(raw string) {
	res := ParseK9sCommand(raw)
	switch res.Type {
	case CmdSwitchView:
		a.SwitchView(res.View)
		a.SetToast(fmt.Sprintf("Switched to :%s", res.View))
	case CmdChatToggle:
		a.SwitchView("chat")
	case CmdRefresh:
		go a.RefreshData()
	case CmdQuit:
		a.TviewApp.Stop()
	case CmdHelp:
		a.openHelpThemeModal()
	case CmdSkinSwitch:
		skin := theme.LoadSkin(res.View, a.BgMode)
		a.ApplySkin(skin)
		a.SetToast(fmt.Sprintf("Applied theme: %s", skin.Name))
	case CmdBgSwitch:
		mode := strings.ToLower(strings.TrimSpace(res.View))
		if mode == "" {
			mode = "transparent"
		}
		a.BgMode = mode
		skin := theme.LoadSkin(a.Skin.Name, a.BgMode)
		a.ApplySkin(skin)
		a.SetToast(fmt.Sprintf("Background mode: %s", a.BgMode))
	default:
		a.SetToast(fmt.Sprintf("Unknown command: %s", res.Raw))
	}
}

// SetToast displays a notification safely without deadlocking the event loop.
func (a *App) SetToast(msg string) {
	a.mu.Lock()
	a.ToastMessage = msg
	a.mu.Unlock()

	// Direct update on current thread (no QueueUpdateDraw deadlock!)
	a.renderContextStatus()

	go func() {
		time.Sleep(3 * time.Second)
		a.mu.Lock()
		if a.ToastMessage == msg {
			a.ToastMessage = ""
		}
		a.mu.Unlock()
		a.TviewApp.QueueUpdateDraw(func() {
			a.renderContextStatus()
		})
	}()
}

// RefreshData fetches all background data concurrently.
func (a *App) RefreshData() {
	a.mu.Lock()
	a.IsRefreshing = true
	a.ToastMessage = "Refreshing data..."
	a.mu.Unlock()

	a.TviewApp.QueueUpdateDraw(func() {
		a.renderContextStatus()
	})

	jiraCreds, _ := auth.ResolveJiraCredentials()
	ghAuth, _ := auth.ResolveGitHubAuth()

	var wg sync.WaitGroup

	// Jira
	wg.Add(1)
	go func() {
		defer wg.Done()
		if jiraCreds == nil {
			a.mu.Lock()
			a.JiraData = &types.JiraOverview{
				Error: "Jira credentials missing. Set JIRA_URL and JIRA_API_TOKEN in ~/.gemini/secrets.env or env.",
			}
			a.mu.Unlock()
			return
		}
		overview, err := jira.FetchOverview(jiraCreds)
		a.mu.Lock()
		if err != nil && overview == nil {
			overview = &types.JiraOverview{Error: err.Error()}
		} else if err != nil && overview != nil {
			overview.Error = err.Error()
		}
		a.JiraData = overview
		a.mu.Unlock()
	}()

	// GitHub
	if ghAuth != nil {
		wg.Add(1)
		go func() {
			defer wg.Done()
			overview, _ := github.FetchOverview(ghAuth)
			a.mu.Lock()
			a.GitHubData = overview
			a.mu.Unlock()
		}()
	}

	// Git
	wg.Add(1)
	go func() {
		defer wg.Done()
		overview, _ := git.FetchLocalReposOverview()
		a.mu.Lock()
		a.GitData = overview
		a.mu.Unlock()
	}()

	wg.Wait()

	a.mu.Lock()
	a.IsRefreshing = false
	a.LastRefreshedAt = time.Now().Format("15:04:05")
	a.ToastMessage = ""
	a.buildActionItems()
	a.mu.Unlock()

	a.TviewApp.QueueUpdateDraw(func() {
		a.renderContextStatus()
		a.renderShortcutMenu()
		a.renderActiveTable()
	})
}

func (a *App) buildActionItems() {
	var items []types.ActionItem

	// 1. GitHub Review Requests
	if a.GitHubData != nil {
		for _, pr := range a.GitHubData.ReviewRequests {
			items = append(items, types.ActionItem{
				ID:         fmt.Sprintf("pr-%d", pr.ID),
				Category:   "Review Request",
				Badge:      "Review Request",
				BadgeColor: "magenta",
				Label:      fmt.Sprintf("%s #%d", pr.Repo, pr.Number),
				Detail:     pr.Title,
				TargetURL:  pr.URL,
				CopyValue:  pr.URL,
			})
		}
	}

	// 2. Jira In Progress
	if a.JiraData != nil {
		for _, issue := range a.JiraData.InProgress {
			items = append(items, types.ActionItem{
				ID:         fmt.Sprintf("jira-%s", issue.ID),
				Category:   "In Progress",
				Badge:      issue.Status,
				BadgeColor: "yellow",
				Label:      issue.Key,
				Detail:     issue.Summary,
				TargetURL:  issue.BrowseURL,
				CopyValue:  issue.Key,
			})
		}
	}

	// 3. Dirty Git Repos
	if a.GitData != nil {
		for _, repo := range a.GitData.Repositories {
			if !repo.IsClean || repo.Ahead > 0 || repo.Behind > 0 {
				var flags []string
				if repo.Staged {
					flags = append(flags, "+staged")
				}
				if repo.Unstaged {
					flags = append(flags, "*unstaged")
				}
				if repo.Untracked {
					flags = append(flags, "?untracked")
				}
				if repo.Stashed {
					flags = append(flags, fmt.Sprintf("$stash(%d)", repo.StashCount))
				}
				if repo.Ahead > 0 {
					flags = append(flags, fmt.Sprintf("↑%d", repo.Ahead))
				}
				if repo.Behind > 0 {
					flags = append(flags, fmt.Sprintf("↓%d", repo.Behind))
				}

				name := repo.Name
				if repo.Group != "" {
					name = fmt.Sprintf("[%s] %s", repo.Group, name)
				}

				items = append(items, types.ActionItem{
					ID:         fmt.Sprintf("git-%s", repo.Path),
					Category:   "Local Worktree",
					Badge:      repo.Branch,
					BadgeColor: "red",
					Label:      name,
					Detail:     strings.Join(flags, " "),
					TargetURL:  repo.Path,
					CopyValue:  repo.Path,
					IsEditor:   true,
				})
			}
		}

		// 4. Where you left off (if no dirty repos)
		if len(items) == 0 && len(a.GitData.LeftOffRepositories) > 0 {
			for _, repo := range a.GitData.LeftOffRepositories {
				name := repo.Name
				if repo.Group != "" {
					name = fmt.Sprintf("[%s] %s", repo.Group, name)
				}
				detail := repo.LastCommit.Message
				if detail == "" {
					detail = "recent commit"
				}

				items = append(items, types.ActionItem{
					ID:         fmt.Sprintf("leftoff-%s", repo.Path),
					Category:   "Where You Left Off",
					Badge:      repo.Branch,
					BadgeColor: "cyan",
					Label:      name,
					Detail:     detail,
					TargetURL:  repo.Path,
					CopyValue:  repo.Path,
					IsEditor:   true,
				})
			}
		}
	}

	a.ActionItems = items
}

// renderContextStatus renders the top-left k9s context info block.
func (a *App) renderContextStatus() {
	var b strings.Builder

	jiraUser := ""
	if a.JiraData != nil && a.JiraData.Username != "" {
		jiraUser = fmt.Sprintf("(%s)", a.JiraData.Username)
	}

	ghUser := ""
	if a.GitHubData != nil && a.GitHubData.Username != "" {
		ghUser = fmt.Sprintf("(%s)", a.GitHubData.Username)
	}

	gitCount := 0
	if a.GitData != nil {
		gitCount = len(a.GitData.Repositories)
	}

	viewTitle := "Action Items"
	switch a.ActiveView {
	case "jira":
		viewTitle = "Jira Tasks"
	case "github":
		viewTitle = "GitHub PRs"
	case "git":
		viewTitle = "Repositories"
	case "chat":
		viewTitle = "Gemini Chat"
	case "detail":
		viewTitle = "Resource Details"
	}

	statusText := fmt.Sprintf("[%s]Ready[white]", a.Skin.Key)
	if a.ToastMessage != "" {
		statusText = fmt.Sprintf("[%s:b]%s[white:-:-]", a.Skin.Suggest, a.ToastMessage)
	} else if a.IsRefreshing {
		statusText = fmt.Sprintf("[%s]Refreshing...[white]", a.Skin.Suggest)
	}

	b.WriteString(fmt.Sprintf("[%s]Context:[white]  [%s]jita/local[white]\n", a.Skin.MenuFg, a.Skin.Border))
	if a.JiraData != nil && a.JiraData.Error != "" {
		b.WriteString(fmt.Sprintf("[%s]Jira:[white]     [%s]✖ Offline[white]\n", a.Skin.MenuFg, a.Skin.Mark))
	} else if a.JiraData != nil && a.JiraData.Username != "" {
		b.WriteString(fmt.Sprintf("[%s]Jira:[white]     [%s]● Connected[white] [#777777]%s[white]\n", a.Skin.MenuFg, a.Skin.Key, jiraUser))
	} else {
		b.WriteString(fmt.Sprintf("[%s]Jira:[white]     [%s]○ Connecting...[white]\n", a.Skin.MenuFg, a.Skin.Suggest))
	}
	b.WriteString(fmt.Sprintf("[%s]GitHub:[white]   [%s]● Connected[white] [#777777]%s[white]\n", a.Skin.MenuFg, a.Skin.Key, ghUser))
	b.WriteString(fmt.Sprintf("[%s]Git:[white]      [%s]%d Repos[white]\n", a.Skin.MenuFg, a.Skin.Border, gitCount))
	b.WriteString(fmt.Sprintf("[%s]View:[white]     [%s:b]%s[white:-:-] • %s", a.Skin.MenuFg, a.Skin.Mark, viewTitle, statusText))

	a.ContextStatusView.SetText(b.String())
}

// setShortcutPair writes a shortcut into two dedicated columns (Key column and Label column)
// for pixel-perfect vertical alignment regardless of key string length.
func (a *App) setShortcutPair(table *tview.Table, row int, colGroup int, key string, label string) {
	keyCol := colGroup * 2
	lblCol := colGroup*2 + 1

	keyCell := tview.NewTableCell(fmt.Sprintf("[%s]<%s>[white]", a.Skin.Key, key)).
		SetSelectable(false).
		SetAlign(tview.AlignRight)

	lblCell := tview.NewTableCell(fmt.Sprintf(" [%s]%s[white]", a.Skin.MenuFg, label)).
		SetSelectable(false).
		SetAlign(tview.AlignLeft)

	table.SetCell(row, keyCol, keyCell)
	table.SetCell(row, lblCol, lblCell)
}

// renderShortcutMenu renders tabular column-aligned shortcut keybindings in the top-right box.
// Shows ONLY shortcuts unique to the currently active view.
func (a *App) renderShortcutMenu() {
	table := a.ShortcutMenuTable
	table.Clear()

	markCount := len(a.MarkedItems)

	// Detail View shortcuts
	if a.ActiveView == "detail" {
		a.setShortcutPair(table, 0, 0, "Esc", "Back to List")
		a.setShortcutPair(table, 0, 1, "o", "Open Target")
		a.setShortcutPair(table, 1, 0, "c", "Copy Value")
		a.setShortcutPair(table, 1, 1, "j/k", "Scroll Details")
		a.setShortcutPair(table, 2, 0, "?", "Help / Themes")
		return
	}

	// Bulk Multi-Select Mode (when 2 or more items are selected with Tab)
	if markCount > 1 {
		a.setShortcutPair(table, 0, 0, "Enter", fmt.Sprintf("Open All (%d)", markCount))
		a.setShortcutPair(table, 0, 1, "c", fmt.Sprintf("Copy All (%d)", markCount))
		a.setShortcutPair(table, 1, 0, "Esc", fmt.Sprintf("Deselect All (%d)", markCount))
		a.setShortcutPair(table, 1, 1, "Tab", "Toggle Mark")
		a.setShortcutPair(table, 2, 0, "?", "Help / Themes")
		return
	}

	// Chat Pane Shortcuts: Unique to chat
	if a.ActiveView == "chat" {
		a.setShortcutPair(table, 0, 0, "Enter", "Send Prompt")
		a.setShortcutPair(table, 0, 1, "Esc", "Scroll / Exit")
		a.setShortcutPair(table, 1, 0, "c", "Copy Answer")
		a.setShortcutPair(table, 1, 1, "a", "Toggle Activity")
		a.setShortcutPair(table, 2, 0, "j/k", "Scroll Chat")
		a.setShortcutPair(table, 2, 1, "?", "Help / Themes")
		return
	}

	// View-specific shortcuts (strictly unique to the active pane)
	switch a.ActiveView {
	case "actionItems":
		a.setShortcutPair(table, 0, 0, "Enter", "Drill Down Detail")
		a.setShortcutPair(table, 0, 1, "o", "Open Target")
		a.setShortcutPair(table, 1, 0, "c", "Copy ID/URL")
		a.setShortcutPair(table, 1, 1, "Tab", "Mark Multi-Item")
		a.setShortcutPair(table, 2, 0, "/", "Filter Actions")
		a.setShortcutPair(table, 2, 1, "j/k", "Select Row")
		a.setShortcutPair(table, 3, 0, "?", "Help / Themes")
	case "jira":
		a.setShortcutPair(table, 0, 0, "Enter", "Inspect Ticket Details")
		a.setShortcutPair(table, 0, 1, "o", "Open in Jira Browser")
		a.setShortcutPair(table, 1, 0, "c", "Copy Ticket Key")
		a.setShortcutPair(table, 1, 1, "Tab", "Mark Multi-Item")
		a.setShortcutPair(table, 2, 0, "/", "Filter Tasks")
		a.setShortcutPair(table, 2, 1, "j/k", "Select Ticket")
		a.setShortcutPair(table, 3, 0, "?", "Help / Themes")
	case "github":
		a.setShortcutPair(table, 0, 0, "Enter", "Inspect PR Details")
		a.setShortcutPair(table, 0, 1, "o", "Open PR on GitHub")
		a.setShortcutPair(table, 1, 0, "c", "Copy PR URL")
		a.setShortcutPair(table, 1, 1, "Tab", "Mark Multi-Item")
		a.setShortcutPair(table, 2, 0, "/", "Filter PRs")
		a.setShortcutPair(table, 2, 1, "j/k", "Select PR")
		a.setShortcutPair(table, 3, 0, "?", "Help / Themes")
	case "git":
		a.setShortcutPair(table, 0, 0, "Enter", "Inspect Worktree")
		a.setShortcutPair(table, 0, 1, "o", "Open in $EDITOR")
		a.setShortcutPair(table, 1, 0, "c", "Copy Repo Path")
		a.setShortcutPair(table, 1, 1, "Tab", "Mark Multi-Item")
		a.setShortcutPair(table, 2, 0, "/", "Filter Repos")
		a.setShortcutPair(table, 2, 1, "j/k", "Select Worktree")
		a.setShortcutPair(table, 3, 0, "?", "Help / Themes")
	}
}

func (a *App) renderActiveTable() {
	switch a.ActiveView {
	case "actionItems":
		a.renderActionTable()
	case "jira":
		a.renderJiraTable()
	case "github":
		a.renderGitHubTable()
	case "git":
		a.renderGitTable()
	case "chat":
		a.renderChat()
	}
}

// toggleMarkCurrentRow toggles multi-select mark on current table row and moves cursor down
func (a *App) toggleMarkCurrentRow() bool {
	var id string
	var nextRow int

	switch a.ActiveView {
	case "actionItems":
		filtered := a.getFilteredActionItems()
		row, _ := a.ActionTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			id = filtered[row-1].ID
			nextRow = row + 1
			if nextRow > len(filtered) {
				nextRow = 1
			}
		}
	case "jira":
		filtered := a.getFilteredJiraItems()
		row, _ := a.JiraTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			id = filtered[row-1].ID
			nextRow = row + 1
			if nextRow > len(filtered) {
				nextRow = 1
			}
		}
	case "github":
		filtered := a.getFilteredGitHubItems()
		row, _ := a.GitHubTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			id = fmt.Sprintf("%d", filtered[row-1].ID)
			nextRow = row + 1
			if nextRow > len(filtered) {
				nextRow = 1
			}
		}
	case "git":
		filtered := a.getFilteredGitItems()
		row, _ := a.GitTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			id = filtered[row-1].Path
			nextRow = row + 1
			if nextRow > len(filtered) {
				nextRow = 1
			}
		}
	default:
		return false
	}

	if id == "" {
		return false
	}

	if a.MarkedItems[id] {
		delete(a.MarkedItems, id)
	} else {
		a.MarkedItems[id] = true
	}

	a.renderActiveTable()
	a.renderShortcutMenu()

	// Advance selection cursor down like k9s
	switch a.ActiveView {
	case "actionItems":
		a.ActionTable.Select(nextRow, 0)
	case "jira":
		a.JiraTable.Select(nextRow, 0)
	case "github":
		a.GitHubTable.Select(nextRow, 0)
	case "git":
		a.GitTable.Select(nextRow, 0)
	}

	return true
}

func (a *App) formatPaneTitle(resource, scope string, count, total int) string {
	var b strings.Builder
	b.WriteString(" ")
	b.WriteString(resource)
	b.WriteString("(")
	b.WriteString(scope)
	b.WriteString(")")
	if a.ActiveFilter != "" && count != total {
		b.WriteString(fmt.Sprintf("[%d/%d]", count, total))
	} else {
		b.WriteString(fmt.Sprintf("[%d]", count))
	}

	if len(a.MarkedItems) > 0 {
		b.WriteString(fmt.Sprintf(" [%d*]", len(a.MarkedItems)))
	}

	if a.ActiveFilter != "" {
		b.WriteString(fmt.Sprintf(" /%s", a.ActiveFilter))
	}

	b.WriteString(" ")
	return b.String()
}

func (a *App) getFilteredActionItems() []types.ActionItem {
	q := strings.ToLower(a.ActiveFilter)
	if q == "" {
		return a.ActionItems
	}
	var res []types.ActionItem
	for _, item := range a.ActionItems {
		if strings.Contains(strings.ToLower(item.Label), q) ||
			strings.Contains(strings.ToLower(item.Detail), q) ||
			strings.Contains(strings.ToLower(item.Category), q) ||
			strings.Contains(strings.ToLower(item.Badge), q) {
			res = append(res, item)
		}
	}
	return res
}

func (a *App) renderActionTable() {
	table := a.ActionTable
	table.Clear()

	filtered := a.getFilteredActionItems()
	table.SetTitle(a.formatPaneTitle("actions", "focus", len(filtered), len(a.ActionItems)))
	setTableHeader(table, 0, []string{"M", "TYPE", "IDENTIFIER", "STATUS / BRANCH", "DETAIL"}, a.Skin)

	row := 1

	for _, item := range filtered {
		color := a.Skin.Fg
		if item.BadgeColor == "magenta" {
			color = a.Skin.Mark
		} else if item.BadgeColor == "yellow" {
			color = a.Skin.Suggest
		} else if item.BadgeColor == "red" {
			color = tcell.ColorRed
		} else if item.BadgeColor == "cyan" {
			color = a.Skin.Border
		}

		mark := " "
		if a.MarkedItems[item.ID] {
			mark = fmt.Sprintf("[%s:b]*[white:-:-]", a.Skin.Mark)
		}

		table.SetCell(row, 0, tview.NewTableCell(mark).SetTextColor(a.Skin.Mark))
		table.SetCell(row, 1, tview.NewTableCell(item.Category).SetTextColor(color))
		table.SetCell(row, 2, tview.NewTableCell(item.Label).SetTextColor(a.Skin.Fg).SetAttributes(tcell.AttrBold))
		table.SetCell(row, 3, tview.NewTableCell(item.Badge).SetTextColor(color))
		table.SetCell(row, 4, tview.NewTableCell(item.Detail).SetTextColor(a.Skin.MenuFg))
		row++
	}

	if row == 1 {
		msg := "✔ All caught up! No review requests or dirty repositories."
		if a.ActiveFilter != "" {
			msg = fmt.Sprintf("No action items matching %q", a.ActiveFilter)
		}
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell(msg).SetTextColor(a.Skin.Key))
		table.Select(1, 0)
	} else {
		curRow, _ := table.GetSelection()
		if curRow < 1 || curRow >= row {
			table.Select(1, 0)
		}
	}
}

func (a *App) getFilteredJiraItems() []types.JiraIssue {
	if a.JiraData == nil {
		return nil
	}
	all := append([]types.JiraIssue{}, a.JiraData.InProgress...)
	all = append(all, a.JiraData.ToDo...)
	all = append(all, a.JiraData.RecentlyCompleted...)

	q := strings.ToLower(a.ActiveFilter)
	if q == "" {
		return all
	}

	var res []types.JiraIssue
	for _, issue := range all {
		if strings.Contains(strings.ToLower(issue.Key), q) ||
			strings.Contains(strings.ToLower(issue.Summary), q) ||
			strings.Contains(strings.ToLower(issue.Status), q) {
			res = append(res, issue)
		}
	}
	return res
}

func (a *App) renderJiraTable() {
	table := a.JiraTable
	table.Clear()

	allCount := 0
	if a.JiraData != nil {
		allCount = len(a.JiraData.InProgress) + len(a.JiraData.ToDo) + len(a.JiraData.RecentlyCompleted)
	}
	filtered := a.getFilteredJiraItems()
	table.SetTitle(a.formatPaneTitle("jira", "assigned", len(filtered), allCount))
	setTableHeader(table, 0, []string{"M", "KEY", "STATUS", "TYPE", "PRIORITY", "SUMMARY"}, a.Skin)

	if a.JiraData == nil {
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell("Connecting to Jira...").SetTextColor(colGray))
		table.Select(1, 0)
		return
	}

	if a.JiraData.Error != "" {
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell(fmt.Sprintf("✖ Jira error: %s", a.JiraData.Error)).SetTextColor(tcell.ColorRed))
		table.Select(1, 0)
		return
	}

	row := 1

	for _, issue := range filtered {
		statusColor := a.Skin.Border
		if issue.Category == "In Progress" {
			statusColor = a.Skin.Suggest
		} else if issue.Category == "Done" {
			statusColor = a.Skin.Key
		}

		mark := " "
		if a.MarkedItems[issue.ID] {
			mark = fmt.Sprintf("[%s:b]*[white:-:-]", a.Skin.Mark)
		}

		table.SetCell(row, 0, tview.NewTableCell(mark).SetTextColor(a.Skin.Mark))
		table.SetCell(row, 1, tview.NewTableCell(issue.Key).SetTextColor(a.Skin.Border).SetAttributes(tcell.AttrBold))
		table.SetCell(row, 2, tview.NewTableCell(issue.Status).SetTextColor(statusColor))
		table.SetCell(row, 3, tview.NewTableCell(issue.IssueType).SetTextColor(a.Skin.MenuFg))
		table.SetCell(row, 4, tview.NewTableCell(issue.Priority).SetTextColor(a.Skin.MenuFg))
		table.SetCell(row, 5, tview.NewTableCell(issue.Summary).SetTextColor(a.Skin.Fg))
		row++
	}

	if row <= 1 {
		msg := "No assigned Jira issues found."
		if a.ActiveFilter != "" {
			msg = fmt.Sprintf("No Jira tasks matching %q", a.ActiveFilter)
		}
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell(msg).SetTextColor(colGray))
		table.Select(1, 0)
	} else {
		curRow, _ := table.GetSelection()
		if curRow < 1 || curRow >= row {
			table.Select(1, 0)
		}
	}
}

func (a *App) getFilteredGitHubItems() []types.GitHubPullRequest {
	if a.GitHubData == nil {
		return nil
	}
	all := append([]types.GitHubPullRequest{}, a.GitHubData.ReviewRequests...)
	all = append(all, a.GitHubData.MyPullRequests...)

	q := strings.ToLower(a.ActiveFilter)
	if q == "" {
		return all
	}

	var res []types.GitHubPullRequest
	for _, pr := range all {
		if strings.Contains(strings.ToLower(pr.Repo), q) ||
			strings.Contains(strings.ToLower(pr.Title), q) ||
			strings.Contains(strings.ToLower(pr.Author), q) {
			res = append(res, pr)
		}
	}
	return res
}

func (a *App) renderGitHubTable() {
	table := a.GitHubTable
	table.Clear()

	allCount := 0
	if a.GitHubData != nil {
		allCount = len(a.GitHubData.ReviewRequests) + len(a.GitHubData.MyPullRequests)
	}
	filtered := a.getFilteredGitHubItems()
	table.SetTitle(a.formatPaneTitle("prs", "reviews", len(filtered), allCount))
	setTableHeader(table, 0, []string{"M", "REPO", "PR #", "ROLE", "AUTHOR", "TITLE"}, a.Skin)

	if a.GitHubData == nil {
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell("Loading GitHub PRs...").SetTextColor(colGray))
		table.Select(1, 0)
		return
	}

	row := 1

	for _, pr := range filtered {
		role := "Authored"
		roleColor := a.Skin.Border
		if pr.IsReview {
			role = "Review Request"
			roleColor = a.Skin.Mark
		}

		mark := " "
		prID := fmt.Sprintf("%d", pr.ID)
		if a.MarkedItems[prID] {
			mark = fmt.Sprintf("[%s:b]*[white:-:-]", a.Skin.Mark)
		}

		table.SetCell(row, 0, tview.NewTableCell(mark).SetTextColor(a.Skin.Mark))
		table.SetCell(row, 1, tview.NewTableCell(pr.Repo).SetTextColor(a.Skin.Fg).SetAttributes(tcell.AttrBold))
		table.SetCell(row, 2, tview.NewTableCell(fmt.Sprintf("#%d", pr.Number)).SetTextColor(a.Skin.Border))
		table.SetCell(row, 3, tview.NewTableCell(role).SetTextColor(roleColor))
		table.SetCell(row, 4, tview.NewTableCell(pr.Author).SetTextColor(a.Skin.MenuFg))
		table.SetCell(row, 5, tview.NewTableCell(pr.Title).SetTextColor(a.Skin.Fg))
		row++
	}

	if row <= 1 {
		msg := "No GitHub pull requests found."
		if a.ActiveFilter != "" {
			msg = fmt.Sprintf("No PRs matching %q", a.ActiveFilter)
		}
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell(msg).SetTextColor(colGray))
		table.Select(1, 0)
	} else {
		curRow, _ := table.GetSelection()
		if curRow < 1 || curRow >= row {
			table.Select(1, 0)
		}
	}
}

func (a *App) getFilteredGitItems() []types.LocalRepoStatus {
	if a.GitData == nil {
		return nil
	}
	all := a.GitData.Repositories
	q := strings.ToLower(a.ActiveFilter)
	if q == "" {
		return all
	}

	var res []types.LocalRepoStatus
	for _, repo := range all {
		if strings.Contains(strings.ToLower(repo.Name), q) ||
			strings.Contains(strings.ToLower(repo.Branch), q) ||
			strings.Contains(strings.ToLower(repo.Group), q) ||
			strings.Contains(strings.ToLower(repo.LastCommit.Message), q) {
			res = append(res, repo)
		}
	}
	return res
}

func (a *App) renderGitTable() {
	table := a.GitTable
	table.Clear()

	allCount := 0
	if a.GitData != nil {
		allCount = len(a.GitData.Repositories)
	}
	filtered := a.getFilteredGitItems()
	table.SetTitle(a.formatPaneTitle("repos", "worktrees", len(filtered), allCount))
	setTableHeader(table, 0, []string{"M", "GROUP", "REPOSITORY", "BRANCH", "STATUS FLAGS", "LAST COMMIT"}, a.Skin)

	if a.GitData == nil {
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell("Loading local repositories...").SetTextColor(colGray))
		table.Select(1, 0)
		return
	}

	row := 1

	for _, repo := range filtered {
		var flags []string
		if repo.Staged {
			flags = append(flags, "+staged")
		}
		if repo.Unstaged {
			flags = append(flags, "*unstaged")
		}
		if repo.Untracked {
			flags = append(flags, "?untracked")
		}
		if repo.Stashed {
			flags = append(flags, fmt.Sprintf("$stash(%d)", repo.StashCount))
		}
		if repo.Ahead > 0 {
			flags = append(flags, fmt.Sprintf("↑%d", repo.Ahead))
		}
		if repo.Behind > 0 {
			flags = append(flags, fmt.Sprintf("↓%d", repo.Behind))
		}

		flagStr := strings.Join(flags, " ")
		if flagStr == "" {
			flagStr = "clean"
		}

		flagColor := a.Skin.Key
		if !repo.IsClean || repo.Ahead > 0 || repo.Behind > 0 {
			flagColor = a.Skin.Suggest
		}

		grp := repo.Group
		if grp == "" {
			grp = "default"
		}

		commitMsg := repo.LastCommit.Message
		if commitMsg == "" {
			commitMsg = "no commits"
		}

		mark := " "
		if a.MarkedItems[repo.Path] {
			mark = fmt.Sprintf("[%s:b]*[white:-:-]", a.Skin.Mark)
		}

		table.SetCell(row, 0, tview.NewTableCell(mark).SetTextColor(a.Skin.Mark))
		table.SetCell(row, 1, tview.NewTableCell(grp).SetTextColor(a.Skin.MenuFg))
		table.SetCell(row, 2, tview.NewTableCell(repo.Name).SetTextColor(a.Skin.Fg).SetAttributes(tcell.AttrBold))
		table.SetCell(row, 3, tview.NewTableCell(repo.Branch).SetTextColor(a.Skin.Border))
		table.SetCell(row, 4, tview.NewTableCell(flagStr).SetTextColor(flagColor))
		table.SetCell(row, 5, tview.NewTableCell(commitMsg).SetTextColor(a.Skin.MenuFg))
		row++
	}

	if row <= 1 {
		msg := "No git repositories found"
		if a.ActiveFilter != "" {
			msg = fmt.Sprintf("No repositories matching %q", a.ActiveFilter)
		}
		table.SetCell(1, 0, tview.NewTableCell(" "))
		table.SetCell(1, 1, tview.NewTableCell(msg).SetTextColor(colGray))
		table.Select(1, 0)
	} else {
		curRow, _ := table.GetSelection()
		if curRow < 1 || curRow >= row {
			table.Select(1, 0)
		}
	}
}

func (a *App) renderChat() {
	var b strings.Builder

	for _, msg := range a.ChatMessages {
		if msg.Role == "user" {
			// Pi harness signature prompt styling
			b.WriteString(fmt.Sprintf("[%s:b]❯ %s[white:-:-]  [#777777]%s[white]\n\n", a.Skin.Key, msg.Content, msg.Timestamp))
		} else {
			header := fmt.Sprintf("[%s:b]⚡ Gemini[white:-:-]  [#777777]%s[white]", a.Skin.Border, msg.Timestamp)
			if msg.Stats != nil {
				header += fmt.Sprintf("  [%s]⚡ %s • %.1fs • %s tok[white]",
					a.Skin.Suggest, msg.Stats.ModelName, float64(msg.Stats.TotalLatencyMs)/1000.0, gemini.FormatTokenCount(msg.Stats.TotalTokens))
			}
			b.WriteString(header + "\n")

			if a.ShowActivityDetail && msg.Stats != nil && len(msg.Stats.ToolsBreakdown) > 0 {
				var tParts []string
				for tName, tInfo := range msg.Stats.ToolsBreakdown {
					tParts = append(tParts, fmt.Sprintf("%s (%d)", tName, tInfo.Count))
				}
				b.WriteString(fmt.Sprintf("[%s]   Tools: %s[white]\n", a.Skin.MenuFg, strings.Join(tParts, ", ")))
			}

			if msg.Content == "" {
				b.WriteString(fmt.Sprintf("[%s]⚡ Thinking...[white]\n\n", a.Skin.Suggest))
			} else {
				b.WriteString(fmt.Sprintf("%s\n\n", msg.Content))
			}
		}
	}

	a.ChatTextView.SetText(b.String())
	a.ChatTextView.ScrollToEnd()

	status := fmt.Sprintf("[%s]● Ready (fast stream)[white] • Model: [%s]gemini-3.1-flash-lite[white]", a.Skin.Key, a.Skin.Border)
	if a.LatestStats != nil {
		status = fmt.Sprintf("[%s]● Ready[white] • Model: [%s]%s[white] • Quota: [%s]%s tok | %d req[white]",
			a.Skin.Key, a.Skin.Border, a.LatestStats.ModelName, a.Skin.Suggest, gemini.FormatTokenCount(a.LatestStats.TotalTokens), a.LatestStats.TotalRequests)
	}
	a.ChatStatusView.SetText(" " + status)
}

func (a *App) sendChatPrompt(prompt string) {
	a.mu.Lock()
	a.ChatMessages = append(a.ChatMessages, types.ChatMessage{
		Role:      "user",
		Content:   prompt,
		Timestamp: time.Now().Format("15:04"),
	})
	// Placeholder for live streaming assistant response
	a.ChatMessages = append(a.ChatMessages, types.ChatMessage{
		Role:      "assistant",
		Content:   "",
		Timestamp: time.Now().Format("15:04"),
	})
	a.mu.Unlock()

	a.TviewApp.QueueUpdateDraw(func() {
		a.ChatStatusView.SetText(fmt.Sprintf(" [%s]● Streaming from Gemini...[white]", a.Skin.Suggest))
		a.renderChat()
	})

	contextSummary := a.buildContextSummary()
	res, err := gemini.StreamLocalGemini(prompt, a.ChatSessionID, contextSummary, func(accumulated string) {
		a.mu.Lock()
		if len(a.ChatMessages) > 0 {
			a.ChatMessages[len(a.ChatMessages)-1].Content = accumulated
		}
		a.mu.Unlock()

		a.TviewApp.QueueUpdateDraw(func() {
			a.renderChat()
		})
	})

	a.mu.Lock()
	if err == nil && res != nil {
		if res.SessionID != "" {
			a.ChatSessionID = res.SessionID
		}
		if res.Stats != nil {
			a.LatestStats = res.Stats
		}
		if len(a.ChatMessages) > 0 {
			a.ChatMessages[len(a.ChatMessages)-1].Content = res.Response
			a.ChatMessages[len(a.ChatMessages)-1].Stats = res.Stats
		}
	} else {
		errMsg := "Failed to connect to local Gemini"
		if err != nil {
			errMsg = err.Error()
		}
		if len(a.ChatMessages) > 0 {
			a.ChatMessages[len(a.ChatMessages)-1].Content = fmt.Sprintf("Error: %s", errMsg)
		}
	}
	a.mu.Unlock()

	a.TviewApp.QueueUpdateDraw(func() {
		a.renderChat()
	})
}

func (a *App) buildContextSummary() string {
	var parts []string
	if a.JiraData != nil && len(a.JiraData.InProgress) > 0 {
		var keys []string
		for _, issue := range a.JiraData.InProgress {
			keys = append(keys, fmt.Sprintf("%s (%s)", issue.Key, issue.Summary))
		}
		parts = append(parts, "In-Progress Jira: "+strings.Join(keys, ", "))
	}
	if a.GitHubData != nil && len(a.GitHubData.ReviewRequests) > 0 {
		var prs []string
		for _, pr := range a.GitHubData.ReviewRequests {
			prs = append(prs, fmt.Sprintf("#%d %s (%s)", pr.Number, pr.Title, pr.Repo))
		}
		parts = append(parts, "GitHub Reviews: "+strings.Join(prs, ", "))
	}
	if a.GitData != nil {
		var dirty []string
		for _, r := range a.GitData.Repositories {
			if !r.IsClean || r.Ahead > 0 {
				dirty = append(dirty, fmt.Sprintf("%s [%s]", r.Name, r.Branch))
			}
		}
		if len(dirty) > 0 {
			parts = append(parts, "Dirty Repos: "+strings.Join(dirty, ", "))
		}
	}
	return strings.Join(parts, "\n")
}

// drillDownCurrentItem enters full-screen detail inspection for the highlighted item (k9s hierarchy navigation)
func (a *App) drillDownCurrentItem() {
	var title string
	var b strings.Builder

	switch a.ActiveView {
	case "actionItems":
		filtered := a.getFilteredActionItems()
		row, _ := a.ActionTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			item := filtered[row-1]
			a.DetailItem = &item
			title = fmt.Sprintf(" detail(%s) ", item.Label)

			targetDisplay := item.TargetURL
			if item.IsEditor {
				targetDisplay = git.ShortenPath(targetDisplay)
			}

			b.WriteString(fmt.Sprintf("[%s:b]IDENTIFIER:[white:-:-] %s\n", a.Skin.Border, item.Label))
			b.WriteString(fmt.Sprintf("[%s:b]CATEGORY:[white:-:-]   %s\n", a.Skin.Border, item.Category))
			b.WriteString(fmt.Sprintf("[%s:b]STATUS:[white:-:-]     %s\n", a.Skin.Border, item.Badge))
			b.WriteString(fmt.Sprintf("[%s:b]TARGET:[white:-:-]     %s\n\n", a.Skin.Border, targetDisplay))
			b.WriteString(fmt.Sprintf("[%s:b]DETAILS:[white:-:-]\n%s\n\n", a.Skin.Suggest, item.Detail))
			b.WriteString("[gray]Press [white]o[gray] to open target, [white]c[gray] to copy, or [white]Esc[gray] to return to list.")
		}
	case "jira":
		filtered := a.getFilteredJiraItems()
		row, _ := a.JiraTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			issue := filtered[row-1]
			a.DetailRawItem = issue
			a.DetailItem = &types.ActionItem{
				ID:        issue.ID,
				Label:     issue.Key,
				TargetURL: issue.BrowseURL,
				CopyValue: issue.Key,
			}
			title = fmt.Sprintf(" detail(%s) ", issue.Key)

			b.WriteString(fmt.Sprintf("[%s:b]KEY:[white:-:-]        %s\n", a.Skin.Border, issue.Key))
			b.WriteString(fmt.Sprintf("[%s:b]STATUS:[white:-:-]     %s (%s)\n", a.Skin.Border, issue.Status, issue.Category))
			b.WriteString(fmt.Sprintf("[%s:b]TYPE:[white:-:-]       %s\n", a.Skin.Border, issue.IssueType))
			b.WriteString(fmt.Sprintf("[%s:b]PRIORITY:[white:-:-]   %s\n", a.Skin.Border, issue.Priority))
			b.WriteString(fmt.Sprintf("[%s:b]UPDATED:[white:-:-]    %s\n", a.Skin.Border, issue.Updated))
			b.WriteString(fmt.Sprintf("[%s:b]BROWSE URL:[white:-:-] %s\n\n", a.Skin.Border, issue.BrowseURL))
			b.WriteString(fmt.Sprintf("[%s:b]SUMMARY / DESCRIPTION:[white:-:-]\n%s\n\n", a.Skin.Suggest, issue.Summary))
			b.WriteString("[gray]Press [white]o[gray] to open in Jira browser, [white]c[gray] to copy key, or [white]Esc[gray] to return to list.")
		}
	case "github":
		filtered := a.getFilteredGitHubItems()
		row, _ := a.GitHubTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			pr := filtered[row-1]
			a.DetailRawItem = pr
			a.DetailItem = &types.ActionItem{
				ID:        fmt.Sprintf("%d", pr.ID),
				Label:     fmt.Sprintf("%s #%d", pr.Repo, pr.Number),
				TargetURL: pr.URL,
				CopyValue: pr.URL,
			}
			title = fmt.Sprintf(" detail(%s#%d) ", pr.Repo, pr.Number)

			role := "Authored"
			if pr.IsReview {
				role = "Review Request (Action Needed)"
			}

			b.WriteString(fmt.Sprintf("[%s:b]REPOSITORY:[white:-:-] %s\n", a.Skin.Border, pr.Repo))
			b.WriteString(fmt.Sprintf("[%s:b]PR NUMBER:[white:-:-]  #%d\n", a.Skin.Border, pr.Number))
			b.WriteString(fmt.Sprintf("[%s:b]ROLE:[white:-:-]       %s\n", a.Skin.Border, role))
			b.WriteString(fmt.Sprintf("[%s:b]AUTHOR:[white:-:-]     %s\n", a.Skin.Border, pr.Author))
			b.WriteString(fmt.Sprintf("[%s:b]UPDATED:[white:-:-]    %s\n", a.Skin.Border, pr.UpdatedAt))
			b.WriteString(fmt.Sprintf("[%s:b]URL:[white:-:-]        %s\n\n", a.Skin.Border, pr.URL))
			b.WriteString(fmt.Sprintf("[%s:b]TITLE:[white:-:-]\n%s\n\n", a.Skin.Suggest, pr.Title))
			b.WriteString("[gray]Press [white]o[gray] to open PR on GitHub, [white]c[gray] to copy URL, or [white]Esc[gray] to return to list.")
		}
	case "git":
		filtered := a.getFilteredGitItems()
		row, _ := a.GitTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			repo := filtered[row-1]
			a.DetailRawItem = repo
			a.DetailItem = &types.ActionItem{
				ID:        repo.Path,
				Label:     repo.Name,
				TargetURL: repo.Path,
				CopyValue: repo.Path,
				IsEditor:  true,
			}
			title = fmt.Sprintf(" detail(%s) ", repo.Name)

			cleanStr := fmt.Sprintf("[%s]Clean[white]", a.Skin.Key)
			if !repo.IsClean {
				cleanStr = fmt.Sprintf("[%s]Dirty (Uncommitted Changes)[white]", a.Skin.Mark)
			}

			b.WriteString(fmt.Sprintf("[%s:b]REPOSITORY:[white:-:-]   %s\n", a.Skin.Border, repo.Name))
			b.WriteString(fmt.Sprintf("[%s:b]GROUP:[white:-:-]        %s\n", a.Skin.Border, repo.Group))
			b.WriteString(fmt.Sprintf("[%s:b]PATH:[white:-:-]         %s\n", a.Skin.Border, git.ShortenPath(repo.Path)))
			b.WriteString(fmt.Sprintf("[%s:b]BRANCH:[white:-:-]       %s\n", a.Skin.Border, repo.Branch))
			b.WriteString(fmt.Sprintf("[%s:b]STATUS:[white:-:-]       %s\n", a.Skin.Border, cleanStr))
			b.WriteString(fmt.Sprintf("[%s:b]COMMITS:[white:-:-]      ↑%d ahead, ↓%d behind\n", a.Skin.Border, repo.Ahead, repo.Behind))
			b.WriteString(fmt.Sprintf("[%s:b]FILES:[white:-:-]        staged: %v, unstaged: %v, untracked: %v, stashes: %d\n\n",
				a.Skin.Border, repo.Staged, repo.Unstaged, repo.Untracked, repo.StashCount))

			b.WriteString(fmt.Sprintf("[%s:b]LATEST COMMIT:[white:-:-]\n", a.Skin.Suggest))
			b.WriteString(fmt.Sprintf("Hash:    %s (%s)\n", repo.LastCommit.ShortHash, repo.LastCommit.Hash))
			b.WriteString(fmt.Sprintf("Author:  %s <%s>\n", repo.LastCommit.Author, repo.LastCommit.Email))
			b.WriteString(fmt.Sprintf("Date:    %s\n", repo.LastCommit.RelativeTime))
			b.WriteString(fmt.Sprintf("Message: %s\n\n", repo.LastCommit.Message))
			b.WriteString("[gray]Press [white]o[gray] to open in $EDITOR, [white]c[gray] to copy path, or [white]Esc[gray] to return to list.")
		}
	default:
		return
	}

	if a.DetailItem == nil {
		return
	}

	a.mu.Lock()
	a.PreviousView = a.ActiveView
	a.ActiveView = "detail"
	a.mu.Unlock()

	a.DetailTextView.SetTitle(title)
	a.DetailTextView.SetText(b.String())
	a.Pages.SwitchToPage("detail")
	a.renderContextStatus()
	a.renderShortcutMenu()
	a.TviewApp.SetFocus(a.DetailTextView)
}

func (a *App) closeDetailView() {
	a.mu.Lock()
	a.ActiveView = a.PreviousView
	a.DetailItem = nil
	a.DetailRawItem = nil
	a.mu.Unlock()

	a.Pages.SwitchToPage(a.ActiveView)
	a.renderContextStatus()
	a.renderShortcutMenu()
	a.TviewApp.SetFocus(a.getActivePrimitive())
}

func (a *App) openDetailTarget() {
	if a.DetailItem == nil {
		return
	}
	if a.DetailItem.IsEditor {
		_ = OpenInEditor(a, a.DetailItem.TargetURL)
		a.SetToast(fmt.Sprintf("Opened %s in $EDITOR", a.DetailItem.Label))
	} else {
		_ = OpenInBrowser(a.DetailItem.TargetURL)
		a.SetToast(fmt.Sprintf("Opened %s in browser", a.DetailItem.Label))
	}
}

func (a *App) copyDetailTarget() {
	if a.DetailItem == nil {
		return
	}
	val := a.DetailItem.CopyValue
	if a.DetailItem.IsEditor {
		val = git.ShortenPath(val)
	}
	_ = CopyToClipboard(val)
	a.SetToast(fmt.Sprintf("Copied %s to clipboard!", a.DetailItem.Label))
}

// openExternalDirect opens an item directly in browser/editor without opening the detail view
func (a *App) openExternalDirect() {
	switch a.ActiveView {
	case "actionItems":
		filtered := a.getFilteredActionItems()
		row, _ := a.ActionTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			item := filtered[row-1]
			if item.IsEditor {
				_ = OpenInEditor(a, item.TargetURL)
				a.SetToast(fmt.Sprintf("Opened %s in $EDITOR", item.Label))
			} else {
				_ = OpenInBrowser(item.TargetURL)
				a.SetToast(fmt.Sprintf("Opened %s in browser", item.Label))
			}
		}
	case "jira":
		filtered := a.getFilteredJiraItems()
		row, _ := a.JiraTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			_ = OpenInBrowser(filtered[row-1].BrowseURL)
			a.SetToast(fmt.Sprintf("Opened %s in Jira", filtered[row-1].Key))
		}
	case "github":
		filtered := a.getFilteredGitHubItems()
		row, _ := a.GitHubTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			_ = OpenInBrowser(filtered[row-1].URL)
			a.SetToast(fmt.Sprintf("Opened PR #%d in browser", filtered[row-1].Number))
		}
	case "git":
		filtered := a.getFilteredGitItems()
		row, _ := a.GitTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			repo := filtered[row-1]
			_ = OpenInEditor(a, repo.Path)
			a.SetToast(fmt.Sprintf("Opened %s in $EDITOR", repo.Name))
		}
	}
}

// openBulkItems opens all Tab-selected items at once
func (a *App) openBulkItems() {
	count := 0
	switch a.ActiveView {
	case "actionItems":
		for _, item := range a.ActionItems {
			if a.MarkedItems[item.ID] {
				if item.IsEditor {
					_ = OpenInEditor(a, item.TargetURL)
				} else {
					_ = OpenInBrowser(item.TargetURL)
				}
				count++
			}
		}
	case "jira":
		if a.JiraData != nil {
			all := append([]types.JiraIssue{}, a.JiraData.InProgress...)
			all = append(all, a.JiraData.ToDo...)
			all = append(all, a.JiraData.RecentlyCompleted...)
			for _, issue := range all {
				if a.MarkedItems[issue.ID] {
					_ = OpenInBrowser(issue.BrowseURL)
					count++
				}
			}
		}
	case "github":
		if a.GitHubData != nil {
			all := append([]types.GitHubPullRequest{}, a.GitHubData.ReviewRequests...)
			all = append(all, a.GitHubData.MyPullRequests...)
			for _, pr := range all {
				prID := fmt.Sprintf("%d", pr.ID)
				if a.MarkedItems[prID] {
					_ = OpenInBrowser(pr.URL)
					count++
				}
			}
		}
	case "git":
		if a.GitData != nil {
			for _, repo := range a.GitData.Repositories {
				if a.MarkedItems[repo.Path] {
					_ = OpenInEditor(a, repo.Path)
					count++
				}
			}
		}
	}

	a.SetToast(fmt.Sprintf("Opened %d selected items!", count))
}

// copyBulkItems copies all Tab-selected items to clipboard
func (a *App) copyBulkItems() {
	var vals []string
	switch a.ActiveView {
	case "actionItems":
		for _, item := range a.ActionItems {
			if a.MarkedItems[item.ID] {
				vals = append(vals, item.CopyValue)
			}
		}
	case "jira":
		if a.JiraData != nil {
			all := append([]types.JiraIssue{}, a.JiraData.InProgress...)
			all = append(all, a.JiraData.ToDo...)
			all = append(all, a.JiraData.RecentlyCompleted...)
			for _, issue := range all {
				if a.MarkedItems[issue.ID] {
					vals = append(vals, issue.Key)
				}
			}
		}
	case "github":
		if a.GitHubData != nil {
			all := append([]types.GitHubPullRequest{}, a.GitHubData.ReviewRequests...)
			all = append(all, a.GitHubData.MyPullRequests...)
			for _, pr := range all {
				prID := fmt.Sprintf("%d", pr.ID)
				if a.MarkedItems[prID] {
					vals = append(vals, pr.URL)
				}
			}
		}
	case "git":
		if a.GitData != nil {
			for _, repo := range a.GitData.Repositories {
				if a.MarkedItems[repo.Path] {
					vals = append(vals, repo.Path)
				}
			}
		}
	}

	if len(vals) > 0 {
		_ = CopyToClipboard(strings.Join(vals, "\n"))
		a.SetToast(fmt.Sprintf("Copied %d items to clipboard!", len(vals)))
	}
}

func (a *App) copyCurrentItem() {
	switch a.ActiveView {
	case "actionItems":
		filtered := a.getFilteredActionItems()
		row, _ := a.ActionTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			item := filtered[row-1]
			_ = CopyToClipboard(item.CopyValue)
			a.SetToast(fmt.Sprintf("Copied %s to clipboard!", item.Label))
		}
	case "jira":
		filtered := a.getFilteredJiraItems()
		row, _ := a.JiraTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			_ = CopyToClipboard(filtered[row-1].Key)
			a.SetToast(fmt.Sprintf("Copied %s to clipboard!", filtered[row-1].Key))
		}
	case "github":
		filtered := a.getFilteredGitHubItems()
		row, _ := a.GitHubTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			_ = CopyToClipboard(filtered[row-1].URL)
			a.SetToast(fmt.Sprintf("Copied PR #%d URL to clipboard!", filtered[row-1].Number))
		}
	case "git":
		filtered := a.getFilteredGitItems()
		row, _ := a.GitTable.GetSelection()
		if row >= 1 && row <= len(filtered) {
			repo := filtered[row-1]
			shortPath := git.ShortenPath(repo.Path)
			_ = CopyToClipboard(shortPath)
			a.SetToast(fmt.Sprintf("Copied %s path (%s) to clipboard!", repo.Name, shortPath))
		}
	}
}

func (a *App) copyLatestChatResponse() {
	a.mu.RLock()
	var lastAssistant string
	for i := len(a.ChatMessages) - 1; i >= 0; i-- {
		if a.ChatMessages[i].Role == "assistant" && a.ChatMessages[i].Content != "" {
			lastAssistant = a.ChatMessages[i].Content
			break
		}
	}
	a.mu.RUnlock()

	if lastAssistant != "" {
		_ = CopyToClipboard(lastAssistant)
		a.SetToast("Copied latest Gemini answer to clipboard!")
	} else {
		a.SetToast("No assistant response to copy")
	}
}

// openHelpThemeModal displays an in-app help and live theme switcher modal.
func (a *App) openHelpThemeModal() {
	skins := theme.ListAvailableSkins()

	themeList := tview.NewList().
		ShowSecondaryText(false)
	themeList.SetBorder(true).
		SetTitle(" Themes (k9s skins) ").
		SetBorderColor(a.Skin.Border)

	currentSkinName := strings.ToLower(a.Skin.Name)
	selectedIdx := 0

	for i, s := range skins {
		skinName := s
		themeList.AddItem(skinName, "", 0, func() {
			a.ApplySkin(theme.LoadSkin(skinName, a.BgMode))
			a.closeHelpThemeModal()
			a.SetToast(fmt.Sprintf("Theme applied: %s (%s bg)", skinName, a.BgMode))
		})
		if skinName == currentSkinName {
			selectedIdx = i
		}
	}

	themeList.SetCurrentItem(selectedIdx)

	// Live preview as cursor moves in list!
	themeList.SetChangedFunc(func(index int, mainText, secondaryText string, shortcut rune) {
		a.ApplySkin(theme.LoadSkin(mainText, a.BgMode))
	})

	bgStatus := tview.NewTextView().SetDynamicColors(true)
	bgStatus.SetBorder(true).SetTitle(" Background Mode [b] ").SetBorderColor(a.Skin.Border)

	updateBgStatus := func() {
		bgLabel := "Transparent (Terminal Default)"
		switch a.BgMode {
		case "native":
			raw := a.Skin.RawBgStr
			if raw == "" || strings.EqualFold(raw, "default") {
				raw = "default"
			}
			bgLabel = fmt.Sprintf("Theme Native (%s)", raw)
		case "black":
			bgLabel = "Pitch Black (#000000)"
		case "light":
			bgLabel = "Paper Light (#fbf1c7)"
		}
		bgStatus.SetText(fmt.Sprintf("[%s]Mode:[white] [%s]%s[white]\n[gray]Press [white]b[gray] to cycle background",
			a.Skin.MenuFg, a.Skin.Key, bgLabel))
	}
	updateBgStatus()

	cycleBgMode := func() {
		switch a.BgMode {
		case "transparent":
			a.BgMode = "native"
		case "native":
			a.BgMode = "black"
		case "black":
			a.BgMode = "light"
		case "light":
			fallthrough
		default:
			a.BgMode = "transparent"
		}
		a.ApplySkin(theme.LoadSkin(a.Skin.Name, a.BgMode))
		updateBgStatus()
		bgStatus.SetBorderColor(a.Skin.Border)
		themeList.SetBorderColor(a.Skin.Border)
	}

	themeList.SetInputCapture(func(event *tcell.EventKey) *tcell.EventKey {
		if event.Rune() == 'b' || event.Rune() == 'B' {
			cycleBgMode()
			return nil
		}
		return event
	})

	helpText := tview.NewTextView().SetDynamicColors(true).SetScrollable(true)
	helpText.SetBorder(true).
		SetTitle(" Global Commands & Shortcuts Reference ").
		SetBorderColor(a.Skin.Border)

	var b strings.Builder
	b.WriteString("[#a7e24c:b]GLOBAL VIEWS (<1-5>):[white:-:-]\n")
	b.WriteString("  [#69d9ed]<1> / :action[white]    Action Items & Focus dashboard\n")
	b.WriteString("  [#69d9ed]<2> / :jira[white]      Jira Sprint Issues (Assigned to you)\n")
	b.WriteString("  [#69d9ed]<3> / :pr[white]        GitHub Pull Requests & Reviews\n")
	b.WriteString("  [#69d9ed]<4> / :git[white]       Tracked Git Worktrees & Status\n")
	b.WriteString("  [#69d9ed]<5> / :chat[white]      Embedded Local Gemini AI Chat\n\n")

	b.WriteString("[#a7e24c:b]GLOBAL COMMANDS (:):[white:-:-]\n")
	b.WriteString("  [#69d9ed]:action, :jira, :pr, :git, :chat[white] Switch views\n")
	b.WriteString("  [#69d9ed]:skin <name>[white]     Switch k9s skin (live preview)\n")
	b.WriteString("  [#69d9ed]:bg <mode>[white]       Switch background (transparent, native, black, light)\n")
	b.WriteString("  [#69d9ed]:r / :refresh[white]    Refresh all background data\n")
	b.WriteString("  [#69d9ed]:q / :quit[white]       Exit application\n\n")

	b.WriteString("[#a7e24c:b]GLOBAL NAVIGATION & HOTKEYS:[white:-:-]\n")
	b.WriteString("  [#69d9ed]<j/k> or <↓/↑>[white]   Move row cursor\n")
	b.WriteString("  [#69d9ed]<g/G>[white]            Jump to top / bottom of table\n")
	b.WriteString("  [#69d9ed]<h/l> or <Tab>[white]   Cycle through view tabs\n")
	b.WriteString("  [#69d9ed]<Tab>[white] (on row)   Mark item for bulk actions\n")
	b.WriteString("  [#69d9ed]<Enter>[white]          Drill down into Resource Detail view\n")
	b.WriteString("  [#69d9ed]<Esc>[white]            Pop back up hierarchy / clear filter\n")
	b.WriteString("  [#69d9ed]</>[white]              Open live filter prompt (filters in real-time)\n")
	b.WriteString("  [#69d9ed]<:>[white]              Open k9s command prompt bar\n")
	b.WriteString("  [#69d9ed]<b>[white] (in theme)   Cycle background: transparent / native / black / light\n")
	b.WriteString("  [#69d9ed]<o>[white]              Open item directly in browser / $EDITOR\n")
	b.WriteString("  [#69d9ed]<c>[white]              Copy key, URL, or path to clipboard\n")
	b.WriteString("  [#69d9ed]<r>[white]              Refresh data immediately\n")
	b.WriteString("  [#69d9ed]<? / h>[white]          Open this Help & Theme Switcher\n")
	b.WriteString("  [#69d9ed]<q>[white]              Quit Jita\n")

	helpText.SetText(b.String())

	themeCol := tview.NewFlex().SetDirection(tview.FlexRow).
		AddItem(themeList, 0, 1, true).
		AddItem(bgStatus, 5, 0, false)

	modalFlex := tview.NewFlex().SetDirection(tview.FlexColumn).
		AddItem(themeCol, 32, 0, true).
		AddItem(helpText, 0, 1, false)

	// Wrap in a centered frame
	wrapper := tview.NewFlex().SetDirection(tview.FlexRow).
		AddItem(nil, 0, 1, false).
		AddItem(modalFlex, 22, 0, true).
		AddItem(nil, 0, 1, false)

	outer := tview.NewFlex().SetDirection(tview.FlexColumn).
		AddItem(nil, 0, 1, false).
		AddItem(wrapper, 96, 0, true).
		AddItem(nil, 0, 1, false)

	a.Pages.AddPage("modal", outer, true, true)
	a.TviewApp.SetFocus(themeList)
}

func (a *App) closeHelpThemeModal() {
	a.Pages.RemovePage("modal")
	a.TviewApp.SetFocus(a.getActivePrimitive())
}

func setTableHeader(table *tview.Table, row int, cols []string, skin *theme.SkinColors) {
	for col, title := range cols {
		table.SetCell(row, col, tview.NewTableCell(title).
			SetTextColor(skin.HeaderFg).
			SetBackgroundColor(skin.HeaderBg). // Transparent tcell.ColorDefault!
			SetAttributes(tcell.AttrBold).
			SetSelectable(false))
	}
}
