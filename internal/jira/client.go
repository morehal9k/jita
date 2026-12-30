package jira

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/morehal9k/jita/internal/auth"
	"github.com/morehal9k/jita/internal/types"
)

type rawJiraIssue struct {
	ID     string `json:"id"`
	Key    string `json:"key"`
	Fields struct {
		Summary   string `json:"summary"`
		IssueType struct {
			Name string `json:"name"`
		} `json:"issuetype"`
		Priority struct {
			Name string `json:"name"`
		} `json:"priority"`
		Status struct {
			Name           string `json:"name"`
			StatusCategory struct {
				Name string `json:"name"`
			} `json:"statusCategory"`
		} `json:"status"`
		Updated string `json:"updated"`
	} `json:"fields"`
}

type jiraSearchResponse struct {
	Issues []rawJiraIssue `json:"issues"`
}

// FetchOverview retrieves assigned issues and categorizes them.
func FetchOverview(creds *auth.JiraCredentials) (*types.JiraOverview, error) {
	if creds == nil || creds.Host == "" || creds.Username == "" || creds.Token == "" {
		return &types.JiraOverview{Error: "Jira credentials missing"}, nil
	}

	client := &http.Client{Timeout: 10 * time.Second}
	authHeader := "Basic " + base64.StdEncoding.EncodeToString([]byte(creds.Username+":"+creds.Token))

	// JQL for active assigned issues
	jqlActive := "assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC"
	activeIssues, err := searchIssues(client, creds.Host, authHeader, jqlActive, 50)
	if err != nil {
		return &types.JiraOverview{
			Username: creds.Username,
			Error:    err.Error(),
		}, err
	}

	// JQL for recently completed issues (last 7 days)
	jqlDone := "assignee = currentUser() AND statusCategory = Done AND updated >= -7d ORDER BY updated DESC"
	doneIssues, _ := searchIssues(client, creds.Host, authHeader, jqlDone, 20)

	overview := &types.JiraOverview{
		Username: creds.Username,
	}

	for _, raw := range activeIssues {
		cat := normalizeCategory(raw.Fields.Status.StatusCategory.Name, raw.Fields.Status.Name)
		issue := types.JiraIssue{
			ID:        raw.ID,
			Key:       raw.Key,
			Summary:   raw.Fields.Summary,
			IssueType: raw.Fields.IssueType.Name,
			Priority:  raw.Fields.Priority.Name,
			Status:    raw.Fields.Status.Name,
			Category:  cat,
			Color:     categoryColor(cat),
			BrowseURL: fmt.Sprintf("%s/browse/%s", creds.Host, raw.Key),
			Updated:   raw.Fields.Updated,
		}

		if cat == "In Progress" {
			overview.InProgress = append(overview.InProgress, issue)
		} else {
			overview.ToDo = append(overview.ToDo, issue)
		}
	}

	for _, raw := range doneIssues {
		issue := types.JiraIssue{
			ID:        raw.ID,
			Key:       raw.Key,
			Summary:   raw.Fields.Summary,
			IssueType: raw.Fields.IssueType.Name,
			Priority:  raw.Fields.Priority.Name,
			Status:    raw.Fields.Status.Name,
			Category:  "Done",
			Color:     "green",
			BrowseURL: fmt.Sprintf("%s/browse/%s", creds.Host, raw.Key),
			Updated:   raw.Fields.Updated,
		}
		overview.RecentlyCompleted = append(overview.RecentlyCompleted, issue)
	}

	return overview, nil
}

type jqlSearchPayload struct {
	JQL        string   `json:"jql"`
	MaxResults int      `json:"maxResults"`
	Fields     []string `json:"fields"`
}

func searchIssues(client *http.Client, host, authHeader, jql string, maxResults int) ([]rawJiraIssue, error) {
	apiURL := fmt.Sprintf("%s/rest/api/3/search/jql", host)

	payload := jqlSearchPayload{
		JQL:        jql,
		MaxResults: maxResults,
		Fields:     []string{"summary", "status", "issuetype", "priority", "updated"},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequest("POST", apiURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", authHeader)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("Jira API error (status %d)", resp.StatusCode)
	}

	var data jiraSearchResponse
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, err
	}

	return data.Issues, nil
}

func normalizeCategory(statusCategoryName, statusName string) string {
	sc := strings.ToLower(statusCategoryName)
	sn := strings.ToLower(statusName)

	if strings.Contains(sc, "progress") || strings.Contains(sn, "progress") || strings.Contains(sn, "review") || strings.Contains(sn, "qa") {
		return "In Progress"
	}
	if strings.Contains(sc, "done") || strings.Contains(sn, "done") || strings.Contains(sn, "closed") || strings.Contains(sn, "resolved") {
		return "Done"
	}
	return "To Do"
}

func categoryColor(category string) string {
	switch category {
	case "In Progress":
		return "yellow"
	case "Done":
		return "green"
	default:
		return "blue"
	}
}
