# Release Please Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make conventional commits drive PlanWeave semantic versions, tags, GitHub Releases, and both macOS binaries without manual tag pushes.

**Architecture:** Configure Release Please in root manifest mode and keep its job in the same workflow as gated Intel and Apple Silicon packaging. Use the Node release strategy for package/changelog maintenance, a generic annotation for the macOS marketing version, and an Actions run number for the bundle build version.

**Tech Stack:** GitHub Actions, Release Please v4, Conventional Commits, Node.js test runner, macOS AppKit packaging scripts.

---

## File structure

- Create `release-please-config.json`: root release strategy and extra macOS version file.
- Create `.release-please-manifest.json`: existing `v1.3.1` baseline.
- Create `CHANGELOG.md`: Release Please-managed release history.
- Create `tests/release-workflow.test.mjs`: workflow, version, and documentation regression contracts.
- Modify `.github/workflows/release-macos.yml`: Release Please job, gated native build matrix, and release asset upload.
- Modify `.github/workflows/ci.yml`: run the release workflow regression test in source safeguards.
- Modify `package.json` and `package-lock.json`: align the initial release version and include the new test in the test script.
- Modify `macos/Resources/Info.plist`: add the generic version annotation.
- Modify `macos/scripts/build-macos.sh`: support a numeric `PLANWEAVE_BUILD_NUMBER` override on the copied plist before signing.
- Modify `README.md`: document Conventional Commits and the Release Please pull request lifecycle.

### Task 1: Lock the release contract with a failing test

- [x] Create `tests/release-workflow.test.mjs` that parses the manifest/config/package files and asserts the workflow triggers on `main`, uses `googleapis/release-please-action@v4`, exports and gates on `release_created`, checks out the release SHA, builds both architectures, uploads to an existing Release, and contains no tag input, tag trigger, version comparison, or `gh release create`.
- [x] Add assertions that package, manifest, and plist versions all equal `1.3.1`, the plist has the generic annotation, and README documents commit-driven releases without manual `git tag` commands.
- [x] Run `node --test tests/release-workflow.test.mjs` and confirm it fails because the repository still has the tag-driven workflow and no Release Please config.

### Task 2: Configure semantic versions and metadata

- [x] Add the root manifest at version `1.3.1` and configure a Node release with `include-component-in-tag: false`, `include-v-in-tag: true`, a deterministic bootstrap SHA, and generic updating of `macos/Resources/Info.plist`.
- [x] Align `package.json` and the root package entries in `package-lock.json` to `1.3.1`, add a starter changelog, and annotate the plist marketing-version line with `x-release-please-version`.
- [x] Extend `macos/scripts/build-macos.sh` so a supplied numeric `PLANWEAVE_BUILD_NUMBER` updates only the copied app plist before signing.

### Task 3: Replace the tag-driven workflow

- [x] Change the workflow trigger to pushes on `main` plus manual dispatch without tag input, grant Release Please permissions, and add the manifest-mode action job with root outputs.
- [x] Gate the existing two-architecture build matrix on `release_created`, check out `needs.release-please.outputs.sha`, pass `github.run_number` as the bundle build number, and name artifacts with the emitted tag.
- [x] Make the publish job depend on Release Please and the builds, prepare combined checksums, and upload DMG, ZIP, checksums, and installation instructions with `gh release upload --clobber`.
- [x] Run `node --test tests/release-workflow.test.mjs` and confirm it passes.

### Task 4: Update contributor guidance and CI

- [x] Replace README tag/version steps with `fix:`, `feat:`, and breaking-change examples plus the release pull request merge lifecycle.
- [x] Add the release workflow test to the package test script and CI source safeguards.
- [x] Re-run the targeted release test after the documentation and CI changes.

### Task 5: Verify and deliver

- [x] Parse both JSON configuration files, validate the plist, run all Node tests, lint, production build, and `git diff --check`.
- [x] Review the final diff against the design requirements and remove any remaining manual-tag release path.
- [x] Commit with a Conventional Commit message, push the verified commit to `origin/main` through `/Users/jack/.ssh/id_rsa_personal`, and verify the remote SHA equals the local commit.
- [x] Inspect the resulting GitHub Actions state and confirm Release Please created or updated the release pull request; report any repository-setting blocker with the exact evidence.
