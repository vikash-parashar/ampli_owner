package main

import (
	"context"
	"fmt"
	"os"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/ssm"
)

// secretEnv lists the settings that may live in SSM Parameter Store as SecureString instead of plain Lambda env.
// GetParameters takes at most 10 names a call.
var secretEnv = []string{
	"DATABASE_URL", "OWNER_TOKEN", "OWNER_TOKEN_NEXT", "TOKEN_KEY", "PLAY_SERVICE_ACCOUNT_JSON",
	"META_APP_SECRET", "TIKTOK_APP_SECRET", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_DEVELOPER_TOKEN", "YOUTUBE_API_KEY",
}

// loadSSM fills unset secrets from SSM when SSM_PREFIX is set (e.g. /ampli-owner/). Parameter names are the prefix
// plus the env name, e.g. /ampli-owner/OWNER_TOKEN. Missing parameters are skipped; a plain env value wins.
func loadSSM(ctx context.Context) error {
	prefix := os.Getenv("SSM_PREFIX")
	if prefix == "" {
		return nil
	}
	cfg, err := config.LoadDefaultConfig(ctx)
	if err != nil {
		return err
	}
	names := make([]string, len(secretEnv))
	for i, n := range secretEnv {
		names[i] = prefix + n
	}
	out, err := ssm.NewFromConfig(cfg).GetParameters(ctx, &ssm.GetParametersInput{Names: names, WithDecryption: aws.Bool(true)})
	if err != nil {
		return fmt.Errorf("read secrets from SSM %s*: %w", prefix, err)
	}
	for _, p := range out.Parameters {
		name := strings.TrimPrefix(aws.ToString(p.Name), prefix)
		if os.Getenv(name) == "" {
			if err := os.Setenv(name, aws.ToString(p.Value)); err != nil {
				return err
			}
		}
	}
	return nil
}
