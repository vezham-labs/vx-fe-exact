use std::path::PathBuf;

fn main() -> Result<(), String> {
    contract::root::built_in(env!("CARGO_MANIFEST_DIR"), 2);
    contract::root::find_for_executable()?;
    let dir = PathBuf::from(
        std::env::args_os()
            .nth(1)
            .ok_or("Expected staged app directory")?,
    )
    .canonicalize()
    .map_err(|e| e.to_string())?;
    let app = exact_macos::build::build_or_stamp_dev_host(&dir, &dir.join(".exact/dev-macos"))
        .map_err(|e| e.to_string())?;
    println!("{}", app.executable.display());
    Ok(())
}
