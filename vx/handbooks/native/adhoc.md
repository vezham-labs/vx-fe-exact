# Install Vezham Native Go on a remote iPhone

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

## Build centrally and sign privately

Use the [Native Go workflow](../../../.github/workflows/native-go.yml) with
`destination=device`. To request a run from a clean, reviewed checkout already
published on `timeline`, use `pnpm nx run native-go:build-device-ci`.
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
pnpm nx run native-go:sign-adhoc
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
pnpm nx run native-go:serve-adhoc --output-style=stream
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
   A remote manual check produces no automated switch report. The
   [connected development flow](./native-go.md#collect-switch-evidence-on-a-physical-apple-device)
   collects that evidence. Verify the iPad separately after the iPhone.
   [Live edits](./native-go.md#private-https-on-a-prepared-worker) need their own
   compatible worker endpoint in the client build.

If installation fails, check that the iPhone can reach the origin, the certificate
chain is trusted, the invitation has time left, and the device is in this exact
profile. Regenerate the profile and sign again if membership changed. Never
publish the IPA to work around an installation error.

## Hosting choices

GitHub Actions provides the device kit. [Artifact downloads](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)
require a signed-in user. Public GitHub Pages and Firebase Hosting's public
directory expose deployed files. A [Google Drive browser download](https://developers.google.com/workspace/drive/api/guides/manage-downloads)
can depend on browser access and redirects. Keep the signed IPA and profile off
all three.

For a future managed service, use a dedicated [Firebase Hosting rewrite](https://firebase.google.com/docs/hosting/full-config#rewrite)
to a trusted backend, atomic one-use redemption in shared storage and short-lived
URLs to a private object bucket. Keep URL paths out of logs. The current
single-process server stores invitations in memory and requires a direct HTTPS
listener or same-host reverse proxy. It does not deploy Firebase resources.
