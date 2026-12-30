package github

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/morehal9k/jita/internal/auth"
	"github.com/morehal9k/jita/internal/types"
)

type searchIssuesResponse struct {
	Items []struct {
		ID            int    `json:"id"`
		Number        int    `json:"number"`
		Title         string `json:"title"`
		HTMLURL       string `json:"html_url"`
		RepositoryURL string `json:"repository_url"`
		UpdatedAt     string `json:"updated_at"`
		User          struct {
			Login string `json:"login"`
		} `json:"user"`
	} `json:"items"`
}

// FetchOverview retrieves review requests and authored PRs for the current user.
func FetchOverview(ghAuth *auth.GitHubAuth) (*types.GitHubOverview, error) {
	if ghAuth == nil || ghAuth.Token == "" {
		return &types.GitHubOverview{Error: "GitHub token missing"}, nil
	}

	client := &http.Client{Timeout: 10 * time.Second}

	// 1. Fetch Review Requests
	reviewPRs, err := searchPRs(client, ghAuth.Token, "is:pr is:open review-requested:@me", true)
	if err != nil {
		return &types.GitHubOverview{
			Username: ghAuth.Username,
			Error:    err.Error(),
		}, err
	}

	// 2. Fetch Authored PRs
	authoredPRs, _ := searchPRs(client, ghAuth.Token, "is:pr is:open author:@me", false)

	return &types.GitHubOverview{
		ReviewRequests: reviewPRs,
		MyPullRequests: authoredPRs,
		Username:       ghAuth.Username,
	}, nil
}

func searchPRs(client *http.Client, token, query string, isReview bool) ([]types.GitHubPullRequest, error) {
	apiURL := fmt.Sprintf("https://api.github.com/search/issues?q=%s&sort=updated&order=desc&per_page=30", url.QueryEscape(query))

	req, err := http.NewRequest("GET", apiURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "jita-cli/1.0")

	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("GitHub API error (status %d)", resp.StatusCode)
	}

	var data searchIssuesResponse
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, err
	}

	var prs []types.GitHubPullRequest
	for _, item := range data.Items {
		repoName := extractRepoFromURL(item.RepositoryURL)
		prs = append(prs, types.GitHubPullRequest{
			ID:        item.ID,
			Number:    item.Number,
			Title:     item.Title,
			URL:       item.HTMLURL,
			Repo:      repoName,
			Author:    item.User.Login,
			IsReview:  isReview,
			UpdatedAt: item.UpdatedAt,
		})
	}

	return prs, nil
}

func extractRepoFromURL(repoURL string) string {
	parts := strings.Split(repoURL, "/")
	if len(parts) >= 2 {
		return parts[len(parts)-2] + "/" + parts[len(parts)-1]
	}
	return repoURL
}
