# PlanWeave Release Please Design

## Goal

Replace the manual tag-driven macOS release process with commit-driven semantic versioning. Contributors only write Conventional Commits; Release Please maintains the version files and changelog, opens the release pull request, and creates the tag and GitHub Release when that pull request is merged.

## Release lifecycle

- Every push to `main` runs `googleapis/release-please-action@v4`.
- `fix:` commits increment the patch version, `feat:` commits increment the minor version, and breaking changes increment the major version.
- Release Please keeps one release pull request current with `package.json`, `package-lock.json`, `macos/Resources/Info.plist`, `.release-please-manifest.json`, and `CHANGELOG.md` changes.
- Merging the release pull request creates the `vX.Y.Z` tag and GitHub Release. No contributor manually edits a version or pushes a tag.
- The existing `v1.3.1` release is the baseline. The first release proposal scans conventional commits after that tag.
- The configuration pins the tagged `v1.3.1` commit as `bootstrap-sha`, so the initial scan is deterministic even if Release Please cannot infer older release metadata.

## Workflow architecture

Release Please and native packaging live in the same GitHub Actions workflow. This is required because events created with the repository `GITHUB_TOKEN` do not trigger a second workflow.

- The `release-please` job owns release pull requests, tags, and GitHub Releases.
- Intel and Apple Silicon build jobs depend on it and run only when its root `release_created` output is `true`.
- The build jobs check out the exact released SHA, assign `github.run_number` as the macOS bundle build number, and upload DMG, ZIP, and per-architecture checksums as workflow artifacts.
- The publish job downloads those artifacts, creates one combined checksum file, and uploads all packages plus the installation guide to the Release that Release Please already created.
- The workflow uploads with `gh release upload --clobber`; it never creates a second Release.

## Version ownership

- Release Please uses the root Node package strategy, so `package.json`, `package-lock.json`, and `CHANGELOG.md` are first-class release files.
- The root manifest starts at `1.3.1`, matching the latest existing tag and macOS marketing version.
- The package files are aligned from the unrelated placeholder `0.1.0` to `1.3.1` during setup.
- `macos/Resources/Info.plist` contains a generic Release Please annotation on `CFBundleShortVersionString`, keeping the app marketing version synchronized with the package version.
- `CFBundleVersion` remains a build identifier rather than a semantic version. CI overrides it on the copied application plist with the numeric Actions run number before signing.

## Permissions and safety

- The workflow grants `contents: write`, `issues: write`, and `pull-requests: write`, as required by Release Please.
- It uses the short-lived repository `GITHUB_TOKEN`; no new personal token or repository secret is required.
- A release is built only from the SHA emitted by Release Please, so mutable `main` state cannot change the packaged source after the tag is created.
- Existing CI continues to validate normal pushes and pull requests independently.

## Validation

Source-level regression tests verify the trigger, permissions, Release Please configuration, output gate, two-architecture matrix, exact release checkout, existing-Release upload, version synchronization, and contributor documentation. The normal lint, build, test, plist validation, JSON parsing, and diff checks remain required before delivery.
