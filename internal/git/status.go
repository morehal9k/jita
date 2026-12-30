package git

import (
	"bufio"
	"bytes"
	"encoding/csv"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/morehal9k/jita/internal/auth"
	"github.com/morehal9k/jita/internal/types"
)

type repoEntry struct {
	Name  string
	Path  string
	Group string
}

// FetchLocalReposOverview scans local repositories from gita or $REPO_DIR.
func FetchLocalReposOverview() (*types.GitOverview, error) {
	myEmail, _ := auth.ResolveGitUser()

	// 1. Try Gita discovery (~/.config/gita)
	entries, isGita := loadGitaEntries()
	source := "gita"
	repoDirEnv := os.Getenv("REPO_DIR")

	if !isGita || len(entries) == 0 {
		if repoDirEnv != "" {
			entries = scanRepoDir(repoDirEnv)
			source = "repo_dir"
		} else {
			source = "none"
		}
	}

	if len(entries) == 0 {
		return &types.GitOverview{
			Source:            source,
			ConfiguredRepoDir: repoDirEnv,
			Repositories:      []types.LocalRepoStatus{},
		}, nil
	}

	// 2. Concurrently inspect repos
	results := make([]types.LocalRepoStatus, len(entries))
	var wg sync.WaitGroup

	for i, entry := range entries {
		wg.Add(1)
		go func(idx int, e repoEntry) {
			defer wg.Done()
			results[idx] = inspectRepo(e, myEmail)
		}(i, entry)
	}

	wg.Wait()

	// 3. Compute LeftOffRepositories
	leftOff := computeLeftOffRepos(results)

	return &types.GitOverview{
		Source:              source,
		ConfiguredRepoDir:   repoDirEnv,
		Repositories:        results,
		LeftOffRepositories: leftOff,
	}, nil
}

// ShortenPath collapses an absolute path's user home directory with ~/
func ShortenPath(path string) string {
	home, err := os.UserHomeDir()
	if err == nil && strings.HasPrefix(path, home) {
		return "~" + strings.TrimPrefix(path, home)
	}
	return path
}

func loadGitaEntries() ([]repoEntry, bool) {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil, false
	}

	gitaDir := filepath.Join(home, ".config", "gita")
	reposCsvPath := filepath.Join(gitaDir, "repos.csv")
	groupsCsvPath := filepath.Join(gitaDir, "groups.csv")

	if _, err := os.Stat(reposCsvPath); os.IsNotExist(err) {
		return nil, false
	}

	// Parse colon-separated groups from groups.csv
	groupMap := make(map[string]string) // repoName -> groupName
	if groupData, err := os.ReadFile(groupsCsvPath); err == nil {
		groupMap = parseGitaGroups(groupData)
	}

	// Parse comma-separated repos from repos.csv: <path>,<name>,...
	repoData, err := os.ReadFile(reposCsvPath)
	if err != nil {
		return nil, false
	}

	entries := parseGitaRepos(repoData, groupMap)
	return entries, len(entries) > 0
}

func parseGitaGroups(data []byte) map[string]string {
	groupMap := make(map[string]string)
	scanner := bufio.NewScanner(bytes.NewReader(data))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		parts := strings.Split(line, ":")
		if len(parts) >= 2 {
			grp := strings.TrimSpace(parts[0])
			members := strings.Fields(parts[1])
			for _, m := range members {
				groupMap[m] = grp
			}
		}
	}
	return groupMap
}

func parseGitaRepos(data []byte, groupMap map[string]string) []repoEntry {
	r := csv.NewReader(bytes.NewReader(data))
	r.FieldsPerRecord = -1
	records, err := r.ReadAll()
	if err != nil {
		return nil
	}

	var entries []repoEntry
	for _, rec := range records {
		if len(rec) >= 2 {
			col0 := strings.TrimSpace(rec[0])
			col1 := strings.TrimSpace(rec[1])

			var path, name string
			if filepath.IsAbs(col0) {
				path = col0
				name = col1
			} else if filepath.IsAbs(col1) {
				path = col1
				name = col0
			} else {
				path = col0
				name = col1
			}

			if name == "" {
				name = filepath.Base(path)
			}
			if path == "" {
				continue
			}

			grp := groupMap[name]
			if grp == "" {
				grp = groupMap[filepath.Base(path)]
			}
			if grp == "" {
				grp = "default"
			}

			entries = append(entries, repoEntry{
				Name:  name,
				Path:  path,
				Group: grp,
			})
		}
	}
	return entries
}

func scanRepoDir(repoDirEnv string) []repoEntry {
	rawPaths := strings.Split(repoDirEnv, ":")
	home, _ := os.UserHomeDir()

	var roots []string
	for _, p := range rawPaths {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if p == "~" {
			roots = append(roots, home)
		} else if strings.HasPrefix(p, "~/") {
			roots = append(roots, filepath.Join(home, p[2:]))
		} else {
			roots = append(roots, p)
		}
	}

	var entries []repoEntry
	seen := make(map[string]bool)

	for _, root := range roots {
		items, err := os.ReadDir(root)
		if err != nil {
			continue
		}

		for _, item := range items {
			if !item.IsDir() {
				continue
			}
			subPath := filepath.Join(root, item.Name())
			gitPath := filepath.Join(subPath, ".git")
			if fi, err := os.Stat(gitPath); err == nil && (fi.IsDir() || fi.Mode().IsRegular()) {
				if !seen[subPath] {
					seen[subPath] = true
					entries = append(entries, repoEntry{
						Name:  item.Name(),
						Path:  subPath,
						Group: filepath.Base(root),
					})
				}
			}
		}
	}

	return entries
}

func inspectRepo(entry repoEntry, myEmail string) types.LocalRepoStatus {
	status := types.LocalRepoStatus{
		Name:    entry.Name,
		Path:    entry.Path,
		Group:   entry.Group,
		IsClean: true,
	}

	// 1. git status --porcelain=v2 --branch
	cmdStatus := exec.Command("git", "-C", entry.Path, "status", "--porcelain=v2", "--branch")
	if out, err := cmdStatus.Output(); err == nil {
		parsePorcelainV2(string(out), &status)
	} else {
		status.Error = err.Error()
		return status
	}

	// 2. git stash list
	cmdStash := exec.Command("git", "-C", entry.Path, "stash", "list")
	if out, err := cmdStash.Output(); err == nil {
		lines := strings.Split(strings.TrimSpace(string(out)), "\n")
		count := 0
		for _, l := range lines {
			if strings.TrimSpace(l) != "" {
				count++
			}
		}
		status.StashCount = count
		status.Stashed = count > 0
	}

	// 3. git log -1
	format := "%H|||%h|||%s|||%an|||%ae|||%cr|||%ct"
	cmdLog := exec.Command("git", "-C", entry.Path, "log", "-1", "--format="+format)
	if out, err := cmdLog.Output(); err == nil {
		parts := strings.Split(strings.TrimSpace(string(out)), "|||")
		if len(parts) >= 7 {
			ts, _ := strconv.ParseInt(parts[6], 10, 64)
			status.LastCommit = types.GitCommitInfo{
				Hash:         parts[0],
				ShortHash:    parts[1],
				Message:      parts[2],
				Author:       parts[3],
				Email:        parts[4],
				RelativeTime: parts[5],
				Timestamp:    ts,
			}

			if myEmail != "" && strings.EqualFold(parts[4], myEmail) {
				status.IsMyLastCommit = true
			}
		}
	}

	status.IsClean = !status.Staged && !status.Unstaged && !status.Untracked
	return status
}

var abRegex = regexp.MustCompile(`\+(\d+)\s+-(\d+)`)

func parsePorcelainV2(output string, status *types.LocalRepoStatus) {
	scanner := bufio.NewScanner(strings.NewReader(output))
	for scanner.Scan() {
		line := scanner.Text()
		if line == "" {
			continue
		}

		if strings.HasPrefix(line, "# branch.head ") {
			status.Branch = strings.TrimSpace(line[len("# branch.head "):])
		} else if strings.HasPrefix(line, "# branch.ab ") {
			match := abRegex.FindStringSubmatch(line)
			if len(match) == 3 {
				status.Ahead, _ = strconv.Atoi(match[1])
				status.Behind, _ = strconv.Atoi(match[2])
			}
		} else if strings.HasPrefix(line, "1 ") || strings.HasPrefix(line, "2 ") {
			parts := strings.Split(line, " ")
			if len(parts) >= 2 {
				xy := parts[1]
				if len(xy) >= 2 {
					if xy[0] != '.' {
						status.Staged = true
					}
					if xy[1] != '.' {
						status.Unstaged = true
					}
				}
			}
		} else if strings.HasPrefix(line, "? ") {
			status.Untracked = true
		} else if strings.HasPrefix(line, "u ") {
			status.Unstaged = true
		}
	}
}

func computeLeftOffRepos(repos []types.LocalRepoStatus) []types.LocalRepoStatus {
	var candidates []types.LocalRepoStatus
	for _, r := range repos {
		if r.IsMyLastCommit || !r.IsClean || r.Ahead > 0 {
			candidates = append(candidates, r)
		}
	}

	sort.Slice(candidates, func(i, j int) bool {
		return candidates[i].LastCommit.Timestamp > candidates[j].LastCommit.Timestamp
	})

	if len(candidates) > 5 {
		return candidates[:5]
	}
	return candidates
}
