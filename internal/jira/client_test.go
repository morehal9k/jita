package jira

import (
	"testing"

	"github.com/morehal9k/jita/internal/auth"
)

func TestFetchOverview(t *testing.T) {
	creds, err := auth.ResolveJiraCredentials()
	if err != nil || creds == nil {
		t.Skip("no creds")
	}

	overview, err := FetchOverview(creds)
	if err != nil {
		t.Fatalf("FetchOverview failed: %v", err)
	}

	t.Logf("Fetched Jira: username=%s, in-progress=%d, todo=%d, recently-completed=%d",
		overview.Username, len(overview.InProgress), len(overview.ToDo), len(overview.RecentlyCompleted))

	for _, item := range overview.InProgress {
		t.Logf("In Progress: %s - %s [%s]", item.Key, item.Summary, item.Status)
	}
}
