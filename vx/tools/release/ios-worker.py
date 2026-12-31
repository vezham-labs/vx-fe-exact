"""Check the pinned Exact worker's inputs without compiling or signing."""
import json
import os
from pathlib import Path
import plistlib
import sys

sys.path.insert(0, str(Path(os.environ["EXACT_ROOT"]) / "toolchain"))
import mobile_release as release
import mobile_worker as worker
from mobile_release import check


def check_project(root, ios, meta):
    # This is the stock packaging project before the device link. No executable exists here.
    check(ios["deviceFamily"] == ["iphone", "ipad"], "expected iPhone and iPad")
    info = {"CFBundleExecutable": meta["name"], "MinimumOSVersion": ios["minimumOS"]}
    project = worker.archive_project(root, info, meta, [1, 2])
    objects = plistlib.loads((project / "project.pbxproj").read_bytes())["objects"]
    settings, = [item["buildSettings"] for item in objects.values() if item.get("buildSettings")]
    expected = {
        "ARCHS": "arm64", "SDKROOT": "iphoneos", "CODE_SIGNING_ALLOWED": "NO",
        "IPHONEOS_DEPLOYMENT_TARGET": "17.0", "TARGETED_DEVICE_FAMILY": "1,2",
        "ASSETCATALOG_COMPILER_APPICON_NAME": "AppIcon", "PRODUCT_BUNDLE_IDENTIFIER": meta["id"],
    }
    for key, value in expected.items():
        check(settings.get(key) == value, f"unexpected worker setting {key}")


def preflight(root, icon, grants, isolated):
    source = root / "source"
    identifier, name = release.identity(source, "ios")
    release.version_check("1.0.0", "1")
    config = json.loads((source / "app.json").read_bytes())
    check(config.get("grants", []) == grants, "unexpected capability grants")
    ios = config["host"]["ios"]
    # Exact requests a private group for each local Swift module, even without a login.
    check(not ios.get("keychainGroups"), "unexpected shared Keychain group")
    path = root / "entitlements.plist"
    groups = worker.keychain_request(path, "sha256:" + release.sha(path))
    expected = [] if isolated else [release.APP_PREFIX + identifier]
    check(plistlib.loads(path.read_bytes()) == ({} if isolated else {release.KEYCHAIN: expected}),
          "unexpected release entitlements")
    meta = {"id": identifier, "name": name, "product": "ios", release.KEYCHAIN: groups}
    release.approve_keychain(ios, meta)
    check_project(root, ios, meta)
    privacy = plistlib.loads((root / "PrivacyInfo.xcprivacy").read_bytes())
    check(privacy.get("NSPrivacyTracking") is False, "unexpected tracking declaration")
    rows = release.run("sips", "-g", "pixelWidth", "-g", "pixelHeight", "-g", "hasAlpha",
                       "-g", "format", icon).splitlines()
    for row in ("  pixelWidth: 1024", "  pixelHeight: 1024", "  hasAlpha: no", "  format: png"):
        check(row in rows, "expected an opaque 1024 by 1024 PNG")
    return {"source": release.source_id(source), "id": identifier, "name": name}


def inspect_archive(root, approval, grants, isolated):
    output = root / "store-input"
    source = root / "source"
    meta = release.approve(source, output, approval, "ios", "1.0.0", "1")
    check(meta["product"] == "ios" and meta["rehearsal"] is True, "expected unsigned rehearsal")
    check(meta[release.KEYCHAIN] == ([] if isolated else [release.APP_PREFIX + meta["id"]]), "unexpected Keychain group")
    archive = output / "App.xcarchive"
    native, plan = release.apple_archive(archive, meta, signed=False)
    check((native, plan) == (meta["native"], meta["plan"]), "worker product changed")
    app = release.only(archive / "Products/Applications", "*.app")
    info = plistlib.loads((app / "Info.plist").read_bytes())
    binary = app / info["CFBundleExecutable"]
    check(release.run("xcrun", "lipo", "-archs", binary).strip() == "arm64",
          "expected a single arm64 device slice")
    check(release.linked_capabilities(app) == set(grants), "unexpected linked capabilities")
    check(release.sha(app / "PrivacyInfo.xcprivacy") == release.sha(root / "PrivacyInfo.xcprivacy"),
          "packaged privacy manifest changed")
    return {key: meta[key] for key in ("id", "compiler", "source", "plan", "native")} | {
        "bundle": app.name, "info": info
    }


if __name__ == "__main__":
    _, directory, product, mode, value = sys.argv
    check(product in ("todos", "notes", "crm"), "unknown rehearsal product")
    grants = ["auth.redirect"] if product == "todos" else []
    folder = Path(directory)
    check(mode in ("preflight", "inspect"), "unknown worker check")
    result = (preflight(folder, Path(value), grants, product == "crm") if mode == "preflight"
              else inspect_archive(folder, value, grants, product == "crm"))
    print(json.dumps(result))
