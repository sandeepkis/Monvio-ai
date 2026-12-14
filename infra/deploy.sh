#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
cd "$SCRIPT_DIR"

AWS_REGION="$(terraform output -raw aws_region)"
ECR_URL="$(terraform output -raw ecr_url)"
CLUSTER="$(terraform output -raw ecs_cluster_name)"
SERVICE="$(terraform output -raw ecs_service_name)"
TASK_DEFINITION="$(terraform output -raw ecs_task_definition_arn)"
SUBNETS="$(terraform output -json private_subnet_ids | tr -d '[]"[:space:]')"
SECURITY_GROUP="$(terraform output -raw ecs_security_group_id)"
if [[ $# -gt 1 ]]; then
  echo "Usage: ./deploy.sh [release-tag]" >&2
  exit 2
fi
if [[ $# -eq 1 ]]; then
  RELEASE_TAG="$1"
elif git -C "$REPO_ROOT" rev-parse --short=12 HEAD >/dev/null 2>&1; then
  RELEASE_TAG="$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)"
else
  RELEASE_TAG="release-$(date -u +%Y%m%d%H%M%S)"
fi
if [[ ! "$RELEASE_TAG" =~ ^[A-Za-z0-9_.-]{1,128}$ ]]; then
  echo "Release tag may contain only letters, numbers, dot, underscore, and hyphen." >&2
  exit 2
fi

aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$ECR_URL"

docker build --platform linux/amd64 --target production \
  -t "$ECR_URL:$RELEASE_TAG" -t "$ECR_URL:latest" "$REPO_ROOT"
docker push "$ECR_URL:$RELEASE_TAG"
docker push "$ECR_URL:latest"

MIGRATION_TASK="$(aws ecs run-task \
  --region "$AWS_REGION" \
  --cluster "$CLUSTER" \
  --task-definition "$TASK_DEFINITION" \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$SECURITY_GROUP],assignPublicIp=DISABLED}" \
  --overrides '{"containerOverrides":[{"name":"api","command":["node","./node_modules/typeorm/cli.js","migration:run","-d","dist/database/data-source.js"]}]}' \
  --query 'tasks[0].taskArn' \
  --output text)"

if [[ -z "$MIGRATION_TASK" || "$MIGRATION_TASK" == "None" ]]; then
  echo "Could not start the database migration task." >&2
  exit 1
fi

aws ecs wait tasks-stopped --region "$AWS_REGION" --cluster "$CLUSTER" --tasks "$MIGRATION_TASK"
MIGRATION_EXIT="$(aws ecs describe-tasks \
  --region "$AWS_REGION" \
  --cluster "$CLUSTER" \
  --tasks "$MIGRATION_TASK" \
  --query "tasks[0].containers[?name=='api'].exitCode | [0]" \
  --output text)"

if [[ "$MIGRATION_EXIT" != "0" ]]; then
  aws ecs describe-tasks --region "$AWS_REGION" --cluster "$CLUSTER" --tasks "$MIGRATION_TASK" \
    --query 'tasks[0].{status:lastStatus,reason:stoppedReason,containers:containers[*].{name:name,exitCode:exitCode,reason:reason}}' \
    --output table >&2
  echo "Migration task failed; the ECS service was not updated." >&2
  exit 1
fi

aws ecs update-service --region "$AWS_REGION" --cluster "$CLUSTER" --service "$SERVICE" --force-new-deployment >/dev/null
aws ecs wait services-stable --region "$AWS_REGION" --cluster "$CLUSTER" --services "$SERVICE"
echo "Deployment completed. Check /health/ready and the ECS service events."
echo "Deployed ECR release tag: $RELEASE_TAG"
