#!/usr/bin/env bash
# Puts the Ampli Owner server and website on https://$DOMAIN. Made for AWS CloudShell; safe to run again to update.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION="${REGION:-ap-south-1}" AWS_PAGER=""
export AWS_DEFAULT_REGION="$AWS_REGION"
DOMAIN="${DOMAIN:-agency.ampliapps.in}"
ZONE="${ZONE:-ampliapps.in}"
STACK="${STACK:-ampli-owner}"
CHANNEL="${YOUTUBE_CHANNEL_ID:-UCoVDcJ2L0ErjzTNvkOgfYZA}"
SSM="/ampli-owner"
ZIP="${ZIP:-ampli-owner-lambda.zip}"
[ -f "$ZIP" ] || { echo "Missing $ZIP. Build it with: make -C server lambda"; exit 1; }

account=$(aws sts get-caller-identity --query Account --output text)
echo "AWS account $account, region $AWS_REGION, address https://$DOMAIN"
read -rp "Is this your own Ampli account? Type yes to go on: " ok
[ "$ok" = yes ] || exit 1

has() { aws ssm get-parameter --name "$SSM/$1" >/dev/null 2>&1; }
put() { # name; the value comes on stdin, so it never shows in the process list or shell history
  python3 -c 'import json,sys; print(json.dumps({"Name": sys.argv[1], "Type": "SecureString", "Value": sys.stdin.read().strip()}))' "$SSM/$1" |
    aws ssm put-parameter --cli-input-json file:///dev/stdin >/dev/null
}
if ! has DATABASE_URL; then
  read -rsp "Postgres connection string (postgres://..., hidden while you paste): " db; echo
  case "$db" in postgres://*|postgresql://*) ;; *) echo "That is not a postgres:// address."; exit 1 ;; esac
  printf %s "$db" | put DATABASE_URL
fi
if ! has YOUTUBE_API_KEY; then
  echo "YouTube Data API key: free from console.cloud.google.com, and more reliable than YouTube's public feed."
  read -rsp "Paste it (hidden), or press Enter to skip for now: " yt; echo
  if [ -n "$yt" ]; then printf %s "$yt" | put YOUTUBE_API_KEY; fi
fi
has OWNER_TOKEN || openssl rand -hex 24 | put OWNER_TOKEN
has TOKEN_KEY || openssl rand -base64 32 | put TOKEN_KEY

cert=$(aws acm list-certificates --certificate-statuses ISSUED PENDING_VALIDATION \
  --query "CertificateSummaryList[?DomainName=='$DOMAIN'].CertificateArn | [0]" --output text)
if [ "$cert" = None ]; then
  cert=$(aws acm request-certificate --domain-name "$DOMAIN" --validation-method DNS --query CertificateArn --output text)
fi
status() { aws acm describe-certificate --certificate-arn "$cert" --query Certificate.Status --output text; }
if [ "$(status)" != ISSUED ]; then
  name=None
  while [ "$name" = None ]; do
    sleep 3
    read -r name value < <(aws acm describe-certificate --certificate-arn "$cert" \
      --query 'Certificate.DomainValidationOptions[0].ResourceRecord.[Name,Value]' --output text) || true
    [ -n "$name" ] || name=None
  done
  host="${name%.}"
  printf '\nDNS RECORD 1 of 2. Add it where %s is managed (GoDaddy > DNS > Add record):\n  Type:  CNAME\n  Name:  %s\n  Value: %s\n\n' \
    "$ZONE" "${host%".$ZONE"}" "$value"
  echo "Waiting for AWS to see it, usually a few minutes. If CloudShell closes, run this script again."
  until [ "$(status)" = ISSUED ]; do
    case "$(status)" in PENDING_VALIDATION|ISSUED) sleep 15 ;; *) echo "Certificate failed: $(status)"; exit 1 ;; esac
  done
fi

bucket="ampli-owner-code-$account-$AWS_REGION"
if ! aws s3api head-bucket --bucket "$bucket" 2>/dev/null; then
  aws s3 mb "s3://$bucket" >/dev/null
fi
key="$(sha256sum "$ZIP" | cut -c1-16).zip"
aws s3 cp --only-show-errors "$ZIP" "s3://$bucket/$key"
aws cloudformation deploy --stack-name "$STACK" --template-file template.yaml --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
  --parameter-overrides CodeBucket="$bucket" CodeKey="$key" DomainName="$DOMAIN" CertificateArn="$cert" YouTubeChannelId="$CHANNEL" PlayBucket="${PLAY_GCS_BUCKET:-}"

run() {
  out=$(mktemp)
  err=$(aws lambda invoke --function-name "$STACK" --cli-binary-format raw-in-base64-out --cli-read-timeout 130 \
    --payload "{\"task\":\"$1\"}" "$out" --query FunctionError --output text)
  if [ "$err" != None ]; then echo "The $1 step failed:"; cat "$out"; echo; exit 1; fi
  echo "$1: $(cat "$out")"
}
run seed
run sync

target=$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='DnsTarget'].OutputValue" --output text)
printf '\nDNS RECORD 2 of 2:\n  Type:  CNAME\n  Name:  %s\n  Value: %s\n' "${DOMAIN%".$ZONE"}" "$target"
printf '\nThen open https://%s and sign in with this owner key. Save it in your password manager and share it with nobody:\n  ' "$DOMAIN"
aws ssm get-parameter --name "$SSM/OWNER_TOKEN" --with-decryption --query Parameter.Value --output text
