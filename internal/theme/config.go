package theme

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// UserConfig stores persistent preferences for theme and background mode.
type UserConfig struct {
	SkinName string `json:"skinName"`
	BgMode   string `json:"bgMode"` // "transparent", "native", "black", "light"
}

// LoadUserConfig reads ~/.config/jita/config.json with safe defaults.
func LoadUserConfig() UserConfig {
	cfg := UserConfig{
		SkinName: "monokai",
		BgMode:   "transparent",
	}

	home, err := os.UserHomeDir()
	if err != nil {
		return cfg
	}

	cfgPath := filepath.Join(home, ".config", "jita", "config.json")
	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return cfg
	}

	_ = json.Unmarshal(data, &cfg)
	if cfg.SkinName == "" {
		cfg.SkinName = "monokai"
	}
	if cfg.BgMode == "" {
		cfg.BgMode = "transparent"
	}
	return cfg
}

// SaveUserConfig writes preferences to ~/.config/jita/config.json.
func SaveUserConfig(cfg UserConfig) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}

	dir := filepath.Join(home, ".config", "jita")
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}

	cfgPath := filepath.Join(dir, "config.json")
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(cfgPath, data, 0644)
}
