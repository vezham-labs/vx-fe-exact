use exact_module_schema::{codegen, local};
use std::{env, path::Path};

#[allow(unused_macros)]
#[macro_use]
#[path = "exact/apple/src/guards.rs"]
mod guards;

// The harness stages only the pinned storage adapter and its type helpers.
#[allow(dead_code)]
mod calls;

fn main() -> Result<(), String> {
    let args: Vec<_> = env::args().collect();
    let [_, app, package] = &args[..] else {
        return Err("Expected an application folder and a local module ID".into());
    };
    let schema = local::interface(Path::new(app), package)?;
    assert_eq!(&schema.package_id, package);
    assert!(!schema.operations.is_empty());
    assert!(
        schema.views.is_empty() && schema.streams.is_empty() && schema.published_values.is_empty()
    );
    let module = codegen::pascal_slug(package);
    let provider = codegen::swift_provider(&module);
    let slices: Vec<_> = schema.slices.iter().map(|s| s.name.as_str()).collect();
    let mut swift = String::new();
    for file in codegen::generate_swift6_package(&schema, &slices, "ExactModules")? {
        swift.push_str(&file.content);
    }
    swift.push_str("import Foundation\nimport ExactAppModules\n");
    calls::adapter(&schema, &module, &provider, &mut swift);
    print!("{swift}");
    Ok(())
}
