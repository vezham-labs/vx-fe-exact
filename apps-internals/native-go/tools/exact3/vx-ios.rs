use exact_apple_tool::build::resident::{InteractiveHost, Resident};
use std::{env, path::PathBuf};

// This driver is staged only in the disposable checkout on a hosted macOS worker.
fn main() {
    let args: Vec<_> = env::args_os().skip(1).collect();
    assert_eq!(args.len(), 2);
    let source = PathBuf::from(&args[0]);
    let out = PathBuf::from(&args[1]);
    assert!(source.is_absolute() && out.is_absolute() && !out.exists());
    let session = "vx-go";
    let check = Resident::preflight_interactive(session, &source).expect("iOS preview preflight");
    assert!(matches!(check.host, InteractiveHost::Resident));
    let app =
        Resident::launch_live(session, &out, &source).expect("iOS simulator development host");
    assert_eq!(app.identifier, "app.vezham.native.go.exact3");
    assert_eq!(app.bundle, out.join("Hello.app"));
}
