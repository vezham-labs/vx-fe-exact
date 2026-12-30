# Install Vezham Native Go on a remote iPhone

**Exact 2 reference.** For Exact 3, use the [current build targets](./exact/defaults.md#mobile-builds).

Use this flow to test the internal `app.vezham.native.go` client without TestFlight.
Apple authorizes the device through a provisioning profile. The private invitation
controls access to the download. An installation still requires the owner's
confirmation on the iPhone.

The [host tests](../../../apps-internals/native-go/tools/install.test.mjs) cover
HTTPS, invitation redemption, the page script, manifest and download with fixture
data. A successful signing run and installation on an actual iPhone are separate
release checks. An iPhone Simulator pass covers neither.

## Prepare Apple signing

1. Get the owner's consent and [register the iPhone](https://developer.apple.com/help/account/devices/register-a-single-device/)
   using its UDID. A different Apple Account is fine. The owner needs no team
   invitation. Keep the UDID off GitHub and out of shared logs.
2. Select the Vezham team and the existing explicit **Vezham Native Go** App ID
   (`app.vezham.native.go`). Use an **Apple Distribution** certificate with its
   private key in the signing Mac's login Keychain. Check with
   `security find-identity -v -p codesigning`. The 40 hexadecimal characters next
   to the identity are its SHA-1 fingerprint. A downloaded certificate alone
   cannot sign. If the identity is missing, check the matching key, certificate
   validity and [Apple's WWDR G3 intermediate](https://developer.apple.com/help/account/certificates/wwdr-intermediate-certificates/).
   Keep the default trust settings.
3. [Create an Ad Hoc profile](https://developer.apple.com/help/account/provisioning-profiles/create-an-ad-hoc-provisioning-profile/)
   under **Profiles → + → Distribution → Ad Hoc**. Select the exact App ID,
   distribution certificate and only the intended iPhone. Download the profile
   to the private Mac. Anyone who obtains the IPA can read the embedded device list.
   Each additional device needs registration, an updated profile and a newly
   signed IPA. The same reviewed device binary can be reused.

### Collect the device ID with consent

With a Mac, use [Finder to copy the UDID](https://developer.apple.com/documentation/xcode/locating-device-identifiers).
Without a Mac, the [Expo website option](https://docs.expo.dev/tutorial/eas/ios-development-build-for-devices/)
can collect it. Use this option only if the owner agrees to share the identifier
with Expo and Vezham. The Native Go installation link does not collect identifiers.

1. A team operator signs into the approved Expo account using EAS CLI, runs
   `eas device:create`, confirms the Apple team and chooses **Website**.
   Send the registration URL privately to the owner.
2. The owner opens the URL in iPhone Safari, taps **Download Profile → Allow**
   and opens **Settings → Profile Downloaded** [within eight minutes](https://support.apple.com/en-us/102400).
   Check the expected registration profile and tap **Install**. Enter the device passcode only on the
   phone. Stop if the profile requests unrelated permissions or management.
3. After Safari confirms success, the operator uses `eas device:list` in a private
   terminal to locate the UDID. Check Apple Developer and register the selected
   device if missing. Expo's registration step alone does not add it to the Apple
   team. Wait for Apple to mark it available before including it in a profile.
   Only the owner needs to approve the collection on the phone.

## Build centrally and sign privately

Use the [Native Go workflow](../../../.github/workflows/native-go.yml) with
`destination=device`. To request a run from a clean, reviewed checkout already
published on `timeline`, use `pnpm nx run native-go:exact2-build-device-ci`.
Wait for a successful job and check the commit, run, attempt and SHA-256 summary.
Download the exact artifact and extract the outer archive only. Its inner
`native-go.zip` targets `aarch64-apple-ios`. The temporary code signature
(`Signature=adhoc`) grants no right to install on a phone.

Use Node 24, pnpm, Python 3 and Xcode on the signing Mac. Run from the repository
root. Use private environment values. The output directory must be new, with
an existing parent outside this checkout. Keep the signing key in Keychain.
Never put a profile, UDID, invitation, IPA or signing key in repository files,
CI artifacts or shell history.

```sh
export VX_DEVICE_ZIP="$HOME/Downloads/native-go.zip"
export VX_DEVICE_COMMIT="<full reviewed commit from the run>"
export VX_DEVICE_SHA256="<inner ZIP digest from the job summary>"
export EXACT_IDENTITY="<Apple Distribution SHA-1>"
export EXACT_PROFILE="$HOME/Downloads/NativeGo.mobileprovision"
export VX_SIGNED_OUTPUT="$HOME/NativeGo-iphone-01"
printf 'Registered iPhone UDID (input hidden) '
read -rs VX_DEVICE_UDID
printf '\n'
export VX_DEVICE_UDID
pnpm nx run native-go:exact2-sign-adhoc
unset VX_DEVICE_UDID EXACT_IDENTITY EXACT_PROFILE
```

Enter the registered UDID at the prompt in a private terminal.
The [signer](../../../apps-internals/native-go/tools/sign-device.mjs) accepts
a reviewed commit in the current branch's ancestry. It checks the digest,
target, app, profile, certificate, membership and dates. It signs with debugging
disabled, packs `Payload/NativeGo.app`, reopens the IPA and verifies the signature,
certificate, entitlements and embedded profile. Keep `NativeGo.ipa` and
`install.json` together in the owner-only output directory. The latter contains
the build version, revision, profile expiration and package checksum.

## Hand off the kit through private GitHub Releases

Skip this step if you serve from the signing Mac. The release store and preview
workers have separate responsibilities. Keep product code and build jobs in
`vx-fe-exact`. Use a dedicated private GitHub repository for signed packages.
Only people authorized to see the embedded device list should have read access.

Authenticate GitHub CLI on each private host with the minimum access it needs.
The [release tool](../../../apps-internals/native-go/tools/private-release.mjs)
checks the owner, repository ID and private visibility. On the signer, review
`VX_SIGNED_OUTPUT` and the destination before explicitly starting an upload.

```sh
pnpm nx run native-go:exact2-check-release-store
VX_ARCHIVE_ADHOC=1 pnpm nx run native-go:exact2-archive-adhoc
```

The second command publishes a private prerelease in `vezham-labs/vx-native-builds`.
Only the IPA and install metadata are included. The prerelease tag uses the
SHA-256 of that metadata. Verify both asset digests and pass the printed
`VX_INSTALL_PIN` to the installer operator over an independently trusted channel.
The pin identifies a specific signed kit. Never resolve the latest release by date.

On the installation host, use read access and a new output directory outside the checkout.

```sh
export VX_INSTALL_PIN="<64 hexadecimal characters from the signing Mac>"
export VX_SIGNED_OUTPUT="$HOME/NativeGo-download-01"
pnpm nx run native-go:exact2-fetch-adhoc
```

The downloader checks the release type, tag, asset list, metadata digest, expiry
and IPA digest before making the directory available. Serve the local verified
copy. The tester needs neither a GitHub login nor a link containing a GitHub token.
Deleting an invitation does not remove archived releases. Apply the team's
retention policy to the private repository separately.

## Serve one invitation

Use a dedicated HTTPS origin reachable by the iPhone with a certificate it trusts.
The installer is independent of the live preview worker. It needs only the two
output files, so it can run on a separate private host with the same reviewed
tools. Preserve owner-only permissions (directory 0700, files 0600).
Choose one configuration and substitute real values for the examples.

**Private network with direct TLS.** Bind a private IPv4 address reachable over
the approved network. Use an owner-only PEM key and a matching full certificate
chain. Unset `VX_INSTALL_PROXY_PORT`.

```sh
export VX_INSTALL_ORIGIN=https://install.example.org:8443
export VX_INSTALL_ADDRESS=10.0.0.8
export VX_INSTALL_TLS_CERT=/private/path/fullchain.pem
export VX_INSTALL_TLS_KEY=/private/path/key.pem
```

**Existing HTTPS proxy on the same machine.** Unset the three direct TLS
settings. Route the entire dedicated origin to `127.0.0.1:8632`. Preserve the
original Host, Origin, Authorization and Range headers. Overwrite
`X-Forwarded-Proto` with `https` only for HTTPS requests. Disable request path,
header and body logging, caching, redirects, injected scripts and sign-in pages.
The iOS installer needs direct access to the two secret URLs without browser cookies.

```sh
export VX_INSTALL_ORIGIN=https://install.example.org
export VX_INSTALL_PROXY_PORT=8632
```

Start the server with `VX_SIGNED_OUTPUT` still set.

```sh
pnpm nx run native-go:exact2-serve-adhoc --output-style=stream
```

The terminal prints a private invitation file path and expiration time. From a
second private terminal, use `pbcopy < "/path/printed/by/the/server/invite.txt"`.
Share the complete link, including the fragment, directly with the registered
owner. Anyone with the link can claim the download. Avoid link shorteners,
public chats, preview bots and opening it yourself.

Safari removes the fragment and redeems it once. The **Install Native Go** button
opens the iOS installer. Separate random manifest and IPA links allow retries and
byte range requests. All links expire 15 minutes after startup or at profile
expiry, whichever comes first. Keep the service up until installation completes.
Stop it with Control-C to invalidate outstanding URLs and remove the invitation
file. Restart for a fresh link if the first was consumed. Stopping the server
cannot revoke a downloaded file or an installed app.

## Verify the remote iPhone

1. Open the full invitation directly in Safari on the registered iPhone running
   iOS 17 or later. Check the version and build, tap **Install Native Go**, confirm
   the iOS prompt and wait for installation. Follow Apple's on-device instructions
   if [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)
   is requested. Never accept an untrusted TLS certificate.
2. Launch **Native Go**. In Todos, add a task, complete, reopen and delete it.
   Check the counts. Leave another task, switch to Inventory, ship one item,
   check the reorder message, receive one and return to an empty Todos list.
3. Record model, iOS version, revision, IPA digest and observed behavior privately.
   Use the optional report below or the [connected development flow](./native-go.md#collect-switch-evidence-on-a-physical-apple-device)
   to check session transitions. Verify the iPad separately after the iPhone.
   [Live edits](./native-go.md#private-https-on-a-prepared-worker) need their own
   compatible worker endpoint in the client build.

If installation fails, check that the iPhone can reach the origin, the certificate
chain is trusted, the invitation has time left, and the device is in this exact
profile. Regenerate the profile and sign again if membership changed. Never
publish the IPA to work around an installation error.

### Check a remote switch report

For builds with switch reporting, the terminal also prints a fresh `VX_SWITCH_RUN`.
Save it for this invitation. After installation, return to the Safari tab and
choose **After installing, check project switching**. Confirm **Start check**
to reset the bundled preview. Perform the steps above without pairing. The
third project boot opens the system share sheet. The tester decides whether
to send the JSON report to the operator. Use a private channel.

On the installation host, keep the same `VX_SIGNED_OUTPUT` and run the following.

```sh
export VX_SWITCH_RUN="<UUID from this installer session>"
export VX_SWITCH_REPORT="$HOME/Downloads/NativeGo-<UUID>.json"
VX_DEVICE_FAMILY=iphone pnpm nx run native-go:exact2-check-adhoc
```

The report must match the invitation, family, commit and executable hash from
the signed IPA. It must contain three consecutive boots in one process with
one active session each. A matching report is a diagnostic observation supplied
by the tester. It provides no hardware attestation or proof of individual UI actions.
Record the tester's results separately. Repeat with a fresh invitation and
`VX_DEVICE_FAMILY=ipad` only after the physical iPhone passes.

## Hosting choices

GitHub Actions provides the device kit. [Artifact downloads](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)
require a signed-in user. Public GitHub Pages and Firebase Hosting's public
directory expose deployed files. A [Google Drive browser download](https://developers.google.com/workspace/drive/api/guides/manage-downloads)
can depend on browser access and redirects. Keep the signed IPA and profile off
all three.

A separate site is optional. The installer serves the entire page and keeps
invitations in memory. Use a direct HTTPS listener or same-host reverse proxy.
[Firebase Spark](https://firebase.google.com/docs/hosting/faq-and-troubleshooting)
blocks IPA hosting on new projects. The private release flow needs no Firebase
resources. A future multi-instance service must store one-use claims atomically.
