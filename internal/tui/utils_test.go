package tui

import (
	"runtime"
	"testing"
)

func TestCopyToClipboard(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("skipping macOS pbcopy test")
	}

	testVal := "jita-copy-test-12345"
	err := CopyToClipboard(testVal)
	if err != nil {
		t.Fatalf("CopyToClipboard error: %v", err)
	}
}
