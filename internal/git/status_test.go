package git

import (
	"os"
	"testing"

	"github.com/morehal9k/jita/internal/types"
)

func TestParsePorcelainV2(t *testing.T) {
	output := `# branch.oid a1b2c3d4e5f6
# branch.head feature/k9s-tui
# branch.upstream origin/feature/k9s-tui
# branch.ab +2 -1
1 .M N... 100644 100644 100644 aaaaaa bbbbbb src/main.go
1 M. N... 100644 100644 100644 cccccc dddddd README.md
? untracked.txt
`
	status := types.LocalRepoStatus{
		IsClean: true,
	}

	parsePorcelainV2(output, &status)

	if status.Branch != "feature/k9s-tui" {
		t.Errorf("status.Branch = %q; want feature/k9s-tui", status.Branch)
	}
	if status.Ahead != 2 {
		t.Errorf("status.Ahead = %d; want 2", status.Ahead)
	}
	if status.Behind != 1 {
		t.Errorf("status.Behind = %d; want 1", status.Behind)
	}
	if !status.Staged {
		t.Errorf("status.Staged = false; want true")
	}
	if !status.Unstaged {
		t.Errorf("status.Unstaged = false; want true")
	}
	if !status.Untracked {
		t.Errorf("status.Untracked = false; want true")
	}
}

func TestParseGitaGroupsAndRepos(t *testing.T) {
	groupsData := []byte(`apps:atbv-ai-factory atbv-bookkeeping:
cicd:argocd atbv-backstage:
foundation:ATB-Ventures/atbv-ciam-foundation apps/atbv-design-system:
`)
	reposData := []byte(`/Users/E94919/REPOS/github.com/ATB-Ventures/atbv-ciam-foundation,ATB-Ventures/atbv-ciam-foundation,,
/Users/E94919/REPOS/github.com/ATB-Ventures/cicd/argocd,argocd,,
/Users/E94919/REPOS/github.com/ATB-Ventures/apps/atbv-ai-factory,atbv-ai-factory,,
`)

	groupMap := parseGitaGroups(groupsData)
	if groupMap["argocd"] != "cicd" {
		t.Errorf("groupMap['argocd'] = %q; want 'cicd'", groupMap["argocd"])
	}
	if groupMap["atbv-ai-factory"] != "apps" {
		t.Errorf("groupMap['atbv-ai-factory'] = %q; want 'apps'", groupMap["atbv-ai-factory"])
	}
	if groupMap["ATB-Ventures/atbv-ciam-foundation"] != "foundation" {
		t.Errorf("groupMap['ATB-Ventures/atbv-ciam-foundation'] = %q; want 'foundation'", groupMap["ATB-Ventures/atbv-ciam-foundation"])
	}

	entries := parseGitaRepos(reposData, groupMap)
	if len(entries) != 3 {
		t.Fatalf("len(entries) = %d; want 3", len(entries))
	}

	if entries[0].Path != "/Users/E94919/REPOS/github.com/ATB-Ventures/atbv-ciam-foundation" {
		t.Errorf("entries[0].Path = %q; want absolute path", entries[0].Path)
	}
	if entries[0].Group != "foundation" {
		t.Errorf("entries[0].Group = %q; want 'foundation'", entries[0].Group)
	}
	if entries[1].Group != "cicd" {
		t.Errorf("entries[1].Group = %q; want 'cicd'", entries[1].Group)
	}
	if entries[2].Group != "apps" {
		t.Errorf("entries[2].Group = %q; want 'apps'", entries[2].Group)
	}
}

func TestShortenPath(t *testing.T) {
	home, _ := os.UserHomeDir()
	fullPath := home + "/REPOS/github.com/momelod/jita"
	short := ShortenPath(fullPath)
	if short != "~/REPOS/github.com/momelod/jita" {
		t.Errorf("ShortenPath(%q) = %q; want ~/REPOS/github.com/momelod/jita", fullPath, short)
	}
}

func TestLiveFetchLocalReposOverview(t *testing.T) {
	overview, err := FetchLocalReposOverview()
	if err != nil {
		t.Fatalf("FetchLocalReposOverview err: %v", err)
	}
	t.Logf("Source: %s, Total Repos: %d", overview.Source, len(overview.Repositories))
	groupsFound := make(map[string]int)
	commitsFound := 0
	for _, r := range overview.Repositories {
		groupsFound[r.Group]++
		if r.LastCommit.Hash != "" {
			commitsFound++
		}
	}
	t.Logf("Groups distribution: %+v", groupsFound)
	t.Logf("Repos with valid last commits: %d / %d", commitsFound, len(overview.Repositories))
}

func TestComputeLeftOffRepos(t *testing.T) {
	repos := []types.LocalRepoStatus{
		{
			Name:       "repo-clean-other",
			IsClean:    true,
			LastCommit: types.GitCommitInfo{Timestamp: 100},
		},
		{
			Name:           "repo-my-commit",
			IsClean:        true,
			IsMyLastCommit: true,
			LastCommit:     types.GitCommitInfo{Timestamp: 200},
		},
		{
			Name:       "repo-dirty",
			IsClean:    false,
			Unstaged:   true,
			LastCommit: types.GitCommitInfo{Timestamp: 300},
		},
	}

	leftOff := computeLeftOffRepos(repos)
	if len(leftOff) != 2 {
		t.Fatalf("len(leftOff) = %d; want 2", len(leftOff))
	}

	// Should be sorted by timestamp descending
	if leftOff[0].Name != "repo-dirty" {
		t.Errorf("leftOff[0] = %q; want repo-dirty", leftOff[0].Name)
	}
	if leftOff[1].Name != "repo-my-commit" {
		t.Errorf("leftOff[1] = %q; want repo-my-commit", leftOff[1].Name)
	}
}
