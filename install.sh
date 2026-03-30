#!/usr/bin/env bash
set -euo pipefail

VERSION="latest"
CHANNEL="${NODEPORTER_CHANNEL:-npm}"
NPM_PACKAGE="${NODEPORTER_NPM_PACKAGE:-nodeporter}"
GITHUB_REPO="${NODEPORTER_GITHUB_REPO:-abelgascia/nodeporter}"

usage() {
  cat <<'USAGE'
NodePorter installer

Usage:
  bash install.sh [-s version] [-c channel] [-p npm_package] [-r github_repo]

Options:
  -s  Version/ref to install (default: latest)
      - npm: 0.1.0, latest
      - github: tag, branch, or commit (latest -> main)
  -c  Channel: npm | github (default: npm)
  -p  npm package name (default: nodeporter)
  -r  GitHub repo owner/repo (default: abelgascia/nodeporter)
  -h  Help

Examples:
  bash install.sh
  bash install.sh -s 0.1.0
  bash install.sh -c github -s main
  bash install.sh -p /Users/you/projects/nodeporter
USAGE
}

while getopts ":s:c:p:r:h" opt; do
  case "$opt" in
    s) VERSION="$OPTARG" ;;
    c) CHANNEL="$OPTARG" ;;
    p) NPM_PACKAGE="$OPTARG" ;;
    r) GITHUB_REPO="$OPTARG" ;;
    h)
      usage
      exit 0
      ;;
    :)
      echo "Error: missing argument for -$OPTARG" >&2
      usage
      exit 1
      ;;
    \?)
      echo "Error: invalid option -$OPTARG" >&2
      usage
      exit 1
      ;;
  esac
done

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: '$1' is required in PATH" >&2
    exit 1
  fi
}

is_local_package_ref() {
  local ref="$1"
  [[ "$ref" == /* || "$ref" == ./* || "$ref" == ../* || "$ref" == file:* || "$ref" == *".tgz" ]]
}

build_spec() {
  if [[ "$CHANNEL" == "npm" ]]; then
    if is_local_package_ref "$NPM_PACKAGE"; then
      if [[ "$VERSION" != "latest" ]]; then
        echo "Warning: -s $VERSION is ignored for local package paths." >&2
      fi
      echo "$NPM_PACKAGE"
      return
    fi

    if [[ "$VERSION" == "latest" ]]; then
      echo "${NPM_PACKAGE}@latest"
    else
      echo "${NPM_PACKAGE}@${VERSION}"
    fi
    return
  fi

  if [[ "$CHANNEL" == "github" ]]; then
    local ref="$VERSION"
    if [[ "$ref" == "latest" ]]; then
      ref="main"
    fi
    echo "github:${GITHUB_REPO}#${ref}"
    return
  fi

  echo "Error: invalid channel '$CHANNEL'. Use npm or github." >&2
  exit 1
}

print_success() {
  local prefix
  prefix="$(npm config get prefix 2>/dev/null || true)"
  local bin_dir="${prefix%/}/bin"

  echo ""
  echo "Install complete."
  if [[ -n "$prefix" ]]; then
    echo "npm prefix: $prefix"
  fi

  if command -v nodeporter >/dev/null 2>&1; then
    echo "Available commands:"
    echo "  - nodeporter -> $(command -v nodeporter)"
  else
    echo "nodeporter is not in PATH."
    if [[ -d "$bin_dir" ]]; then
      echo "Add to your shell: export PATH=\"$bin_dir:\$PATH\""
    fi
  fi

  if command -v np >/dev/null 2>&1; then
    echo "  - np         -> $(command -v np)"
  fi

  if command -v npt >/dev/null 2>&1; then
    echo "  - npt        -> $(command -v npt)"
  fi

  echo ""
  echo "Try now:"
  echo "  nodeporter live"
  echo "  np live"
}

main() {
  require_cmd npm

  local spec
  spec="$(build_spec)"

  echo "Installing NodePorter..."
  echo "Channel: $CHANNEL"
  echo "Spec:  $spec"

  npm install --global "$spec"
  print_success
}

main "$@"
