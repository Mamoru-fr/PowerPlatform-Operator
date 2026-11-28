#!/usr/bin/env bash
#
# import-source.sh — macOS/Linux version of import-source.ps1
#
# Reads a "source pack" text file containing blocks:
#
#   ===== FILE: src/file.ts =====
#   content
#   ===== END FILE =====
#
# and writes each file under the destination directory.
#
# Usage:
#   ./import-source.sh [-i <input-file>] [-d <destination>] [--dry-run] [--force] [--backup]
#
# Long PowerShell-style flags are also accepted:
#   -InputFile, -Destination, -DryRun, -Force, -Backup
#
set -euo pipefail

# ---------------------------------------------------------------- defaults

INPUT_FILE="./operator-source.txt"
DESTINATION="."
DRY_RUN=false
FORCE=false
BACKUP=false

# ---------------------------------------------------------------- helpers

RED=$'\033[31m'
GREEN=$'\033[32m'
YELLOW=$'\033[33m'
CYAN=$'\033[36m'
GRAY=$'\033[90m'
BOLD=$'\033[1m'
RESET=$'\033[0m'

log()  { printf '%s\n' "$*"; }
cyan() { printf '%s%s%s\n' "$CYAN" "$*" "$RESET"; }
green(){ printf '%s%s%s\n' "$GREEN" "$*" "$RESET"; }
yellow(){ printf '%s%s%s\n' "$YELLOW" "$*" "$RESET"; }
gray() { printf '%s%s%s\n' "$GRAY" "$*" "$RESET"; }

# Canonical absolute path (resolves .., symlinks, relative segments).
# Uses perl's Cwd::abs_path — no coreutils/brew dependency.
# For paths that don't exist yet, resolves the deepest existing parent
# then appends the remaining segments (abs_path returns undef otherwise).
canonical() {
    perl -MCwd -MFile::Spec -e '
        my $p = $ARGV[0];
        # Make absolute first (relative to cwd), then canonicalize.
        my ($vol, $dir, $file) = File::Spec->splitpath($p);
        my $is_abs = ($vol ne "") || ($dir =~ m{^/});
        my $base = $is_abs ? "" : Cwd::getcwd();
        my $full = $is_abs ? $p : "$base/$p";
        my ($v2, $d2, $f2) = File::Spec->splitpath($full);
        my @dirs = File::Spec->splitdir($d2);
        my $i = 0;
        while ($i < @dirs) {
            my $cand = File::Spec->catdir($v2, @dirs[0..$i]);
            last unless -e $cand;
            $i++;
        }
        my $existing = $i > 0 ? File::Spec->catdir($v2, @dirs[0..$i-1]) : ($v2 ne "" ? $v2 : "/");
        my $abs = Cwd::abs_path($existing);
        $abs = $existing unless defined $abs && $abs ne "";
        my @rest = (@dirs[$i..$#dirs], $f2);
        my $rest = join("/", grep { defined && length } @rest);
        print $rest ne "" ? "$abs/$rest" : $abs;
    ' "$1" 2>/dev/null || printf '%s' "$1"
}

# SHA-256 hex of a file, or empty string if the file does not exist.
file_hash() {
    local p="$1"
    if [[ -f "$p" ]]; then
        shasum -a 256 "$p" | awk '{print $1}'
    else
        printf ''
    fi
}

# SHA-256 hex of a string (no trailing newline added).
string_hash() {
    printf '%s' "$1" | shasum -a 256 | awk '{print $1}'
}

# True if $2 is inside directory $1 (both canonicalized).
is_child_path() {
    local parent="$1" child="$2"
    local parent_c child_c
    parent_c="$(canonical "$parent")"
    child_c="$(canonical "$child")"
    [[ -n "$parent_c" && -n "$child_c" ]] || return 1
    if [[ "$parent_c" != */ ]]; then parent_c="${parent_c}/"; fi
    [[ "$child_c" == "$parent_c"* ]]
}

# ---------------------------------------------------------------- usage

usage() {
    cat <<'EOF'
Usage: import-source.sh [options]

Options:
  -i, --input FILE        Source pack file (default: ./operator-source.txt)
  -d, --destination DIR   Destination directory (default: .)
      --dry-run           Show what would happen, write nothing
      --force             Overwrite existing files without skipping
      --backup            Backup existing files to .operator-backup/<timestamp>/
  -h, --help              Show this help

PowerShell-style flags (-InputFile, -Destination, -DryRun, -Force, -Backup)
are also accepted for drop-in compatibility.
EOF
}

# ---------------------------------------------------------------- arg parsing

while [[ $# -gt 0 ]]; do
    case "$1" in
        -i|--input|-InputFile)
            [[ $# -ge 2 ]] || { echo "Missing value for $1" >&2; exit 2; }
            INPUT_FILE="$2"; shift 2 ;;
        -d|--destination|-Destination)
            [[ $# -ge 2 ]] || { echo "Missing value for $1" >&2; exit 2; }
            DESTINATION="$2"; shift 2 ;;
        --dry-run|-DryRun)   DRY_RUN=true; shift ;;
        --force|-Force)      FORCE=true; shift ;;
        --backup|-Backup)    BACKUP=true; shift ;;
        -h|--help)           usage; exit 0 ;;
        *)
            echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
done

# ---------------------------------------------------------------- preflight

if [[ ! -f "$INPUT_FILE" ]]; then
    log "${RED}Source file not found: $INPUT_FILE${RESET}"
    exit 1
fi

INPUT_PATH="$(canonical "$INPUT_FILE")"

if [[ ! -d "$DESTINATION" ]]; then
    if [[ "$DRY_RUN" == true ]]; then
        log "[DRY] Destination would be created: $DESTINATION"
    else
        mkdir -p "$DESTINATION"
    fi
fi

DESTINATION_PATH="$(canonical "$DESTINATION")"

# ---------------------------------------------------------------- parse blocks
#
# Extract (path, content) pairs from the source pack using perl.
# Blocks are emitted as: path NUL content NUL — safe for arbitrary content.

BLOCK_COUNT="$(perl -0777 -e '
    my $content = <STDIN>;
    my $count = 0;
    while ($content =~ /^===== FILE: (.+?) =====\s*\r?\n(.*?)\r?\n===== END FILE =====/msg) {
        $count++;
    }
    print $count;
' < "$INPUT_PATH")"

if [[ "$BLOCK_COUNT" == "0" ]]; then
    log "${RED}No files found in source document.${RESET}"
    log ""
    log "Expected format:"
    log ""
    log "  ===== FILE: src/file.ts ====="
    log "  content"
    log "  ===== END FILE ====="
    exit 1
fi

# ---------------------------------------------------------------- header

log ""
cyan "Operator Source Import"
log "----------------------"
log "Shell       : $BASH_VERSION"
log "Source      : $INPUT_PATH"
log "Destination : $DESTINATION_PATH"
log "Files       : $BLOCK_COUNT"
log "Dry run     : $DRY_RUN"
log "Force       : $FORCE"
log "Backup      : $BACKUP"
log ""

WRITTEN=0
UNCHANGED=0
SKIPPED=0
BACKED_UP=0

BACKUP_ROOT=""
if [[ "$BACKUP" == true && "$DRY_RUN" == false ]]; then
    TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
    BACKUP_ROOT="${DESTINATION_PATH}/.operator-backup/${TIMESTAMP}"
fi

# ---------------------------------------------------------------- main loop

# Re-extract pairs and iterate. We re-run perl and read NUL-delimited fields.
while IFS= read -r -d '' REL_PATH && IFS= read -r -d '' FILE_CONTENT; do
    REL_PATH="${REL_PATH#"${REL_PATH%%[![:space:]]*}"}"   # ltrim
    REL_PATH="${REL_PATH%"${REL_PATH##*[![:space:]]}"}"   # rtrim

    # Transport format uses "/"; on macOS that is already the separator.
    # Normalize any stray backslashes just in case.
    REL_PATH="${REL_PATH//\\//}"

    # Reject absolute paths.
    if [[ "$REL_PATH" == /* ]]; then
        log "${RED}Absolute path rejected: $REL_PATH${RESET}"
        exit 1
    fi

    # Split into segments and validate.
    IFS='/' read -ra SEGMENTS <<< "$REL_PATH"
    for seg in "${SEGMENTS[@]}"; do
        if [[ "$seg" == ".." ]]; then
            log "${RED}Parent traversal rejected: $REL_PATH${RESET}"
            exit 1
        fi
        if [[ "$seg" == ".git" || "$seg" == "node_modules" || "$seg" == "output" ]]; then
            log "${RED}Forbidden project path: $REL_PATH${RESET}"
            exit 1
        fi
    done

    TARGET_PATH="$(canonical "${DESTINATION_PATH}/${REL_PATH}")"

    if ! is_child_path "$DESTINATION_PATH" "$TARGET_PATH"; then
        log "${RED}Path escaped destination: $REL_PATH${RESET}"
        exit 1
    fi

    # IMPORTANT: do NOT unescape characters here. The exporter writes raw
    # source content; converting sequences like '\_' or '\[' would risk
    # corrupting legitimate source code.

    NEW_HASH="$(string_hash "$FILE_CONTENT")"
    EXISTING_HASH="$(file_hash "$TARGET_PATH")"

    if [[ -n "$EXISTING_HASH" && "$EXISTING_HASH" == "$NEW_HASH" ]]; then
        gray "[SAME]  $REL_PATH"
        UNCHANGED=$((UNCHANGED + 1))
        continue
    fi

    if [[ "$DRY_RUN" == true ]]; then
        if [[ -f "$TARGET_PATH" ]]; then
            yellow "[DIFF]  $REL_PATH"
        else
            green  "[NEW]   $REL_PATH"
        fi
        continue
    fi

    if [[ -f "$TARGET_PATH" && "$FORCE" == false ]]; then
        yellow "[SKIP]  $REL_PATH"
        SKIPPED=$((SKIPPED + 1))
        continue
    fi

    if [[ "$BACKUP" == true && -f "$TARGET_PATH" ]]; then
        BACKUP_PATH="${BACKUP_ROOT}/${REL_PATH}"
        BACKUP_DIR="$(dirname "$BACKUP_PATH")"
        if [[ ! -d "$BACKUP_DIR" ]]; then
            mkdir -p "$BACKUP_DIR"
        fi
        cp -p "$TARGET_PATH" "$BACKUP_PATH"
        BACKED_UP=$((BACKED_UP + 1))
    fi

    PARENT_DIR="$(dirname "$TARGET_PATH")"
    if [[ ! -d "$PARENT_DIR" ]]; then
        mkdir -p "$PARENT_DIR"
    fi

    # Write UTF-8 without BOM, preserving content exactly (no trailing newline added).
    printf '%s' "$FILE_CONTENT" > "$TARGET_PATH"

    if [[ -n "$EXISTING_HASH" ]]; then
        yellow "[WRITE] $REL_PATH"
    else
        green  "[NEW]   $REL_PATH"
    fi
    WRITTEN=$((WRITTEN + 1))

done < <(perl -0777 -e '
    my $content = <STDIN>;
    while ($content =~ /^===== FILE: (.+?) =====\s*\r?\n(.*?)\r?\n===== END FILE =====/msg) {
        print $1, "\0", $2, "\0";
    }
' < "$INPUT_PATH")

# ---------------------------------------------------------------- summary

log ""
green "Import completed."
log "Written   : $WRITTEN"
log "Unchanged : $UNCHANGED"
log "Skipped   : $SKIPPED"

if [[ "$BACKUP" == true ]]; then
    log "Backed up : $BACKED_UP"
    if [[ -n "$BACKUP_ROOT" ]]; then
        log "Backup    : $BACKUP_ROOT"
    fi
fi

log ""
if [[ "$DRY_RUN" == true ]]; then
    cyan "Dry run only. No project file was modified."
else
    cyan "Recommended next command: npm run check"
fi
