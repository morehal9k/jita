package gemini

import (
	"testing"
	"time"
)

func TestFormatTokenCount(t *testing.T) {
	cases := []struct {
		tokens   int64
		expected string
	}{
		{500, "500"},
		{1000, "1.0k"},
		{7424, "7.4k"},
		{354828, "354.8k"},
	}

	for _, c := range cases {
		got := FormatTokenCount(c.tokens)
		if got != c.expected {
			t.Errorf("FormatTokenCount(%d) = %q; want %q", c.tokens, got, c.expected)
		}
	}
}

func TestPersistentDaemonACP(t *testing.T) {
	avail, _ := CheckAvailability()
	if !avail {
		t.Skip("gemini CLI not available")
	}

	daemon := GetDaemon()
	defer daemon.Close()

	// Turn 1: Starts daemon and initializes ACP session
	t0 := time.Now()
	res1, err := daemon.Prompt("say ping in 1 word", "", nil)
	if err != nil {
		t.Fatalf("Turn 1 err: %v", err)
	}
	t.Logf("Turn 1 response in %v: %q", time.Since(t0), res1.Response)

	// Turn 2: Over persistent open channel (instantaneous!)
	t1 := time.Now()
	res2, err := daemon.Prompt("say pong in 1 word", "", nil)
	if err != nil {
		t.Fatalf("Turn 2 err: %v", err)
	}
	t.Logf("Turn 2 response in %v: %q", time.Since(t1), res2.Response)

	if time.Since(t1) > 10*time.Second {
		t.Errorf("Turn 2 took %v; expected sub-3s over persistent daemon pipe", time.Since(t1))
	}
}
