# WAVS Wall: releasing, updating, rolling back

Versions are `0.x.y` until the event. Release candidates are tagged `wall-v0.x.y-rc.N`; the final one is `wall-v1.0.0` (Dec 26, after the release-gatekeeper says GO). The Lead approves every release (pushing a version bump publishes it); nobody else tags, bumps the version on the release branch or publishes.

## What a release contains

A GitHub Release named "WAVS Wall X.Y.Z" on https://github.com/jendrisdrummer-jpg/WAVS-Dashboard/releases, with:

| File | Used for |
|---|---|
| `WAVS-Wall-X.Y.Z.dmg` | First install on a Mac, and rollback by hand |
| `WAVS-Wall-X.Y.Z-mac.zip` | The in-app updater (a zip of `WAVS Wall.app`, universal Intel + Apple Silicon) |
| Release notes | The matching section of `apps/wavs-wall/CHANGELOG.md`; the updater shows them |

The updater reads `GET /repos/jendrisdrummer-jpg/WAVS-Dashboard/releases?per_page=20`, takes the highest-version non-draft, non-pre-release whose tag starts with `wall-v`, and looks for the asset named exactly `WAVS-Wall-<version>-mac.zip`. Do not rename the files. Release candidates are marked "pre-release" by the workflow.

The zip is made by electron-builder's own mac zip target, which keeps the app bundle's symlinks and the ad-hoc signature intact. Do not re-zip the app by hand (Finder's "Compress" or a plain `zip` can break the Electron frameworks' symlinks and the signature, and the app then will not open). Builds are universal and ad-hoc signed (`identity: "-"`); there is no Apple Developer ID.

## How a release happens (automatic)

1. Make sure `npm test` in `apps/wavs-wall` is green.
2. Bump `version` in `apps/wavs-wall/package.json` to X.Y.Z (for a release candidate, `X.Y.Z-rc.N`).
3. Add a `## X.Y.Z` section at the top of `apps/wavs-wall/CHANGELOG.md`, in plain English. The heading must be exactly the version. It becomes the release notes; the job fails with a clear error if it is missing.
4. Commit and push to the branch `claude/clever-cannon-y09gz3` (or to the default branch).
5. GitHub tests, builds the .dmg and .zip on a Mac runner (about 15 minutes) and publishes the Release `wall-vX.Y.Z` (`-rc.` versions as pre-release). Nothing to click on GitHub. The user then sees Update Available in the app and installs it with one click; updates never install by themselves.

The release job runs after every push to those two branches but only acts when the version in `package.json` has no complete Release yet: no Release `wall-vX.Y.Z`, or one that is missing `WAVS-Wall-X.Y.Z.dmg` or `WAVS-Wall-X.Y.Z-mac.zip` (then the missing file is attached). If the Release already has both files, the job ends green without doing anything, so ordinary pushes and merges never re-release. Pushes to any other branch only run the tests and build (artifact, no Release).

Watch the "WAVS Wall Mac app" run in the Actions tab, open the Release page, check both files are attached, then on a Mac: Check for Updates... should offer it. A Release made by the workflow does not start a second workflow run.

After the Dec 22 feature freeze, only bump the version for a P0/P1 fix the Lead approved. From Dec 26 the freeze rule below applies. Pushing a version bump to the release branch publishes immediately, so the Lead (and after the freeze, only the Lead, and for 1.0.0 only after the release-gatekeeper says GO) decides when a bump is pushed.

## Manual ways to publish (fallbacks)

Use these if the automatic path is not wanted or not working (steps 1 to 4 above first, with the version set and CHANGELOG written):

- **GitHub website:** Releases > Draft a new release > "Choose a tag": type `wall-vX.Y.Z` (create new tag) > Target: the branch to release > Publish. The workflow builds on a Mac and attaches the .dmg and .zip; notes come from CHANGELOG.md if left empty.
- **One click:** GitHub > Actions > "WAVS Wall Mac app" > Run workflow > pick the branch, tick "release" > Run. The workflow creates the tag `wall-v<package.json version>` on that commit.
- **Tag and push:** `git tag wall-vX.Y.Z && git push origin wall-vX.Y.Z` (release candidates: `wall-v0.2.0-rc.1`).

All paths check that the tag version equals the `package.json` version (fails if not). If they disagree: fix `package.json`, delete the tag (`git push origin :refs/tags/wall-vX.Y.Z`), tag again.

Without a release, every push touching `apps/wavs-wall` still builds and uploads the dmg and zip as a run artifact (Actions run page, "Artifacts"), which is how to try a build without releasing.

## Installing the first time (Mac Studio)

1. Download `WAVS-Wall-X.Y.Z.dmg` from the Releases page, open it, drag WAVS Wall to Applications.
2. The app is not signed with an Apple Developer ID, so macOS blocks it the first time. Either right-click the app and choose Open, then Open again; or try to open it, then go to System Settings > Privacy & Security, scroll to the message about "WAVS Wall" and click Open Anyway.
3. Allow camera access (for the capture device) and local network access (for ProPresenter and Companion) when asked.

## Updating

In WAVS Wall choose WAVS Wall menu > Check for Updates... It tells you if a newer version exists, shows what changed, downloads it and restarts into it (the wall output goes black for about 10 seconds). When a newer version has been found, the menu item reads "Update Available (vX.Y.Z)...". Your shows and media are not touched. Do not update in the middle of a service.

Before it swaps, the updater moves the old app to `~/Documents/WAVS Wall/backups/WAVS Wall <old version>.app`. It keeps the 2 newest backups and deletes older ones. Updates only work from an installed app in Applications (not from the disk image or from source).

## Rolling back

The quickest way, with no internet needed: choose WAVS Wall menu > Roll Back to Previous Version (vX.Y.Z)... The item appears only when a backup of a different version exists in `~/Documents/WAVS Wall/backups`. Confirm "Roll Back and Restart"; the app swaps itself for that backup, keeps the version you were running as a new backup (so you can roll forward again), and restarts. The wall goes black for about 10 seconds, so do not do it during a service. If the swap fails, the updater puts the old app back.

If the menu item is missing or the app will not open, roll back by hand:

1. Go to the Releases page and download the `.dmg` of the older version you want (keep the last known good .dmg on the Mac Studio's disk too, so this works without internet). The app bundles in `~/Documents/WAVS Wall/backups` also work: quit WAVS Wall and drag the backup into Applications, choose Replace.
2. Quit WAVS Wall, open the .dmg, drag WAVS Wall to Applications and choose Replace.
3. If the Gatekeeper prompt appears, repeat the Open Anyway step above.

Shows and media live in `~/Documents/WAVS Wall`, outside the app, so installing, updating or rolling back does not delete them. Never delete that folder as part of a rollback. A show saved by a newer version should still open in an older one because the show file format only changes backwards compatibly, but copy the folder before rolling back across versions if you are unsure. Note: 0.2.0 converts 0.1 shows to numbered layers on open, so copy the folder before rolling back from 0.2.0 to 0.1.0 in case 0.1.0 cannot read a show saved by 0.2.0.

Roll Back only offers 0.2.0 or newer, never a 0.1.x version. Before any update or Roll Back, the app copies your shows to `~/Documents/WAVS Wall/backups/shows-<version>-<date>/` first; if that copy fails, nothing is installed. The newest 5 of these copies are kept.

The app also keeps its own per-show backups in `~/Documents/WAVS Wall/show-backups/` (the 10 newest per show). To restore one: copy the backup file into `~/Documents/WAVS Wall/shows/` with a new name (so it doesn't replace the current show), then open it from the Shows list.

The updater only moves forward, so after rolling back, Check for Updates... will offer the newer version again. Ignore it until the Lead says otherwise.

## Freeze rule

From Dec 26 the version on the Mac Studio is locked. No updates, no Check for Updates... clicks, no new installs. Only the Lead can approve a release after the Dec 22 feature freeze (P0/P1 fixes only), and `wall-v1.0.0` only after the release-gatekeeper says GO. The previous good .dmg stays on the Mac Studio for rollback. The Resolume/ProVideoPlayer fallback stays installed.
