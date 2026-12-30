#!/bin/sh
set -eu

branch=${1:?"Usage: bun run worktree <branch> [base]"}
base=${2:-master}
main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
folder="$main/.worktrees/$(printf %s "$branch" | tr / -)"

if git show-ref --verify --quiet "refs/heads/$branch"; then
	git worktree add "$folder" "$branch"
else
	git worktree add -b "$branch" "$folder" "$base"
fi

for file in .env.local .dev.vars; do
	if [ -f "$main/apps/api/$file" ]; then
		ln -s "$main/apps/api/$file" "$folder/apps/api/$file"
	fi
done

cd "$folder"
bun install
echo "Ready: $folder"
