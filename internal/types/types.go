package types

// JiraIssue represents a Jira ticket.
type JiraIssue struct {
	ID        string `json:"id"`
	Key       string `json:"key"`
	Summary   string `json:"summary"`
	IssueType string `json:"issueType"`
	Priority  string `json:"priority"`
	Status    string `json:"status"`
	Category  string `json:"category"` // "In Progress", "To Do", "Done"
	Color     string `json:"color"`
	BrowseURL string `json:"browseUrl"`
	Updated   string `json:"updated"`
}

// JiraOverview holds categorized issues.
type JiraOverview struct {
	InProgress        []JiraIssue
	ToDo              []JiraIssue
	RecentlyCompleted []JiraIssue
	Username          string
	Error             string
}

// GitHubPullRequest represents a GitHub PR or review request.
type GitHubPullRequest struct {
	ID        int    `json:"id"`
	Number    int    `json:"number"`
	Title     string `json:"title"`
	URL       string `json:"url"`
	Repo      string `json:"repo"`
	Author    string `json:"author"`
	IsReview  bool   `json:"isReview"`
	UpdatedAt string `json:"updatedAt"`
}

// GitHubOverview holds PR and review data.
type GitHubOverview struct {
	ReviewRequests []GitHubPullRequest
	MyPullRequests []GitHubPullRequest
	Username       string
	Error          string
}

// GitCommitInfo represents the most recent commit in a worktree.
type GitCommitInfo struct {
	Hash         string `json:"hash"`
	ShortHash    string `json:"shortHash"`
	Message      string `json:"message"`
	Author       string `json:"author"`
	Email        string `json:"email"`
	RelativeTime string `json:"relativeTime"`
	Timestamp    int64  `json:"timestamp"`
}

// LocalRepoStatus represents a local git repository.
type LocalRepoStatus struct {
	Name           string        `json:"name"`
	Path           string        `json:"path"`
	Branch         string        `json:"branch"`
	Group          string        `json:"group"`
	IsClean        bool          `json:"isClean"`
	Staged         bool          `json:"staged"`
	Unstaged       bool          `json:"unstaged"`
	Untracked      bool          `json:"untracked"`
	Stashed        bool          `json:"stashed"`
	StashCount     int           `json:"stashCount"`
	Ahead          int           `json:"ahead"`
	Behind         int           `json:"behind"`
	LastCommit     GitCommitInfo `json:"lastCommit"`
	IsMyLastCommit bool          `json:"isMyLastCommit"`
	Error          string        `json:"error"`
}

// GitOverview holds local repository statuses.
type GitOverview struct {
	Source              string            `json:"source"` // "gita", "repo_dir", or "none"
	ConfiguredRepoDir   string            `json:"configuredRepoDir"`
	Repositories        []LocalRepoStatus `json:"repositories"`
	LeftOffRepositories []LocalRepoStatus `json:"leftOffRepositories"`
	Error               string            `json:"error"`
}

// ActionItem represents an aggregated high-priority focus item.
type ActionItem struct {
	ID        string
	Category  string // "Review Request", "In Progress", "Local Worktree", "Where You Left Off"
	Badge     string
	BadgeColor string
	Label     string
	Detail    string
	TargetURL string
	CopyValue string
	IsEditor  bool
}

// ToolStat represents counts for an individual tool.
type ToolStat struct {
	Count   int `json:"count"`
	Success int `json:"success"`
	Fail    int `json:"fail"`
}

// GeminiModelStats holds detailed quota, token, and tool metrics.
type GeminiModelStats struct {
	ModelName       string              `json:"modelName"`
	TotalTokens     int64               `json:"totalTokens"`
	PromptTokens    int64               `json:"promptTokens"`
	CandidateTokens int64               `json:"candidateTokens"`
	CachedTokens    int64               `json:"cachedTokens"`
	ThoughtTokens   int64               `json:"thoughtTokens"`
	TotalRequests   int                 `json:"totalRequests"`
	TotalLatencyMs  int64               `json:"totalLatencyMs"`
	TotalTools      int                 `json:"totalTools"`
	ToolsBreakdown  map[string]ToolStat `json:"toolsBreakdown"`
}

// GeminiResponse holds output and metadata from local Gemini CLI.
type GeminiResponse struct {
	SessionID string            `json:"sessionId"`
	Response  string            `json:"response"`
	Stats     *GeminiModelStats `json:"stats,omitempty"`
	Error     string            `json:"error,omitempty"`
}

// ChatMessage represents a single message in the conversation.
type ChatMessage struct {
	Role      string            `json:"role"` // "user" or "assistant"
	Content   string            `json:"content"`
	Timestamp string            `json:"timestamp"`
	Stats     *GeminiModelStats `json:"stats,omitempty"`
}
